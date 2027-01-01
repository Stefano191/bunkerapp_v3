package expo.modules.maptiles

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import okhttp3.Interceptor
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.zip.Inflater
import kotlin.math.PI
import kotlin.math.atan
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.sinh

/**
 * The same tile processing the web map does in src/features/map/tile-processing.ts:
 * cuts the white surroundings out of PDOK's aerial photos, and turns AHN LiDAR heights
 * into terrain tiles. Keep the two in step.
 */
class TileInterceptor(private val referer: String) : Interceptor {
  override fun intercept(chain: Interceptor.Chain): Response {
    val request = chain.request()
    val url = request.url
    return when {
      url.host == RELIEF_HOST -> relief(chain, request)
      url.host == "service.pdok.nl" && url.encodedPath.startsWith("/hwh/luchtfot") ->
        photo(chain.proceed(request))
      else -> chain.proceed(request)
    }
  }

  private fun photo(response: Response): Response {
    val body = response.body ?: return response
    if (!response.isSuccessful || body.contentType()?.subtype != "jpeg") return response
    val type = body.contentType()
    val bytes = body.bytes()
    val cut = if (bytes.size <= BLANK_TILE_BYTES) transparentTile else cutWhite(bytes)
    val out = cut ?: bytes
    val outType = if (cut == null) type else PNG
    return response.newBuilder()
      .header("Content-Type", outType.toString())
      .header("Content-Length", out.size.toString())
      .body(out.toResponseBody(outType))
      .build()
  }

  /** `null` when the photo has no white surroundings, so it can be used as it is. */
  private fun cutWhite(jpeg: ByteArray): ByteArray? {
    val options = BitmapFactory.Options().apply { inMutable = true }
    val bitmap = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size, options) ?: return null
    val width = bitmap.width
    val height = bitmap.height
    val pixels = IntArray(width * height)
    bitmap.getPixels(pixels, 0, width, 0, 0, width, height)
    if (!clearWhite(pixels, width, height)) return null
    bitmap.setHasAlpha(true)
    bitmap.setPixels(pixels, 0, width, 0, 0, width, height)
    return png(bitmap)
  }

  /** Makes white that reaches the tile edge transparent, as PDOK draws "no photo". */
  private fun clearWhite(pixels: IntArray, width: Int, height: Int): Boolean {
    fun whiteness(color: Int) = min(Color.red(color), min(Color.green(color), Color.blue(color)))
    val cleared = BooleanArray(pixels.size)
    val queue = IntArray(pixels.size)
    var size = 0
    fun visit(i: Int, least: Int) {
      if (!cleared[i] && whiteness(pixels[i]) >= least) {
        cleared[i] = true
        queue[size++] = i
      }
    }
    for (x in 0 until width) {
      visit(x, SEED)
      visit((height - 1) * width + x, SEED)
    }
    for (y in 0 until height) {
      visit(y * width, SEED)
      visit(y * width + width - 1, SEED)
    }
    var head = 0
    while (head < size) {
      val i = queue[head++]
      if (i % width > 0) visit(i - 1, GROW)
      if (i % width < width - 1) visit(i + 1, GROW)
      if (i >= width) visit(i - width, GROW)
      if (i < pixels.size - width) visit(i + width, GROW)
    }
    if (size < MIN_WHITE) return false
    // The compression leaves a pale fringe along the border, a few pixels wide.
    var start = 0
    repeat(FRINGE_WIDTH) {
      val end = size
      for (n in start until end) {
        val i = queue[n]
        if (i % width > 0) visit(i - 1, FRINGE)
        if (i % width < width - 1) visit(i + 1, FRINGE)
        if (i >= width) visit(i - width, FRINGE)
        if (i < pixels.size - width) visit(i + width, FRINGE)
      }
      start = end
    }
    for (n in 0 until size) pixels[queue[n]] = 0
    return true
  }

  /** Whether a tile touches the area AHN has measured, roughly the Netherlands. */
  private fun mayHaveLidar(z: Int, x: Int, y: Int): Boolean {
    val size = (1 shl z).toDouble()
    fun longitude(column: Int) = column / size * 360 - 180
    fun latitude(row: Int) = Math.toDegrees(atan(sinh(PI * (1 - 2 * row / size))))
    return longitude(x + 1) > 3.2 && longitude(x) < 7.3 &&
      latitude(y) > 50.7 && latitude(y + 1) < 53.6
  }

  private fun relief(chain: Interceptor.Chain, request: Request): Response {
    val (model, z, x, y) = request.url.pathSegments.let {
      Tile(it[0], it[1].toInt(), it[2].toInt(), it[3].removeSuffix(".png").toInt())
    }
    val lidar = if (z >= LIDAR_MIN_ZOOM && mayHaveLidar(z, x, y)) {
      lidar(chain, model, z, x, y)
    } else {
      null
    }
    val heights = lidar ?: terrain(chain, z, x, y)
    val response = Response.Builder().request(request).protocol(Protocol.HTTP_1_1)
    if (heights == null) {
      return response.code(404).message("No heights").body(ByteArray(0).toResponseBody(PNG)).build()
    }
    val tile = terrarium(heights, if (lidar != null) LIDAR_EXAGGERATION else 1f)
    return response.code(200).message("OK")
      .header("Cache-Control", "public, max-age=604800")
      .header("Content-Type", PNG.toString())
      .body(tile.toResponseBody(PNG))
      .build()
  }

  private data class Tile(val model: String, val z: Int, val x: Int, val y: Int)

  private fun fetch(chain: Interceptor.Chain, url: String): ByteArray? =
    chain.proceed(Request.Builder().url(url).header("Referer", referer).build()).use {
      if (it.isSuccessful) it.body?.bytes() else null
    }

  /** AHN heights at half a metre; `null` where AHN has none (abroad and at sea). */
  private fun lidar(chain: Interceptor.Chain, model: String, z: Int, x: Int, y: Int): FloatArray? {
    val span = 2 * ORIGIN / (1 shl z)
    val west = -ORIGIN + x * span
    val north = ORIGIN - y * span
    val crs = "http://www.opengis.net/def/crs/EPSG/0/3857"
    val url = "https://service.pdok.nl/rws/ahn/wcs/v1_0?SERVICE=WCS&VERSION=2.0.1" +
      "&REQUEST=GetCoverage&COVERAGEID=${model}_05m&FORMAT=image/tiff" +
      "&SUBSETTINGCRS=$crs&OUTPUTCRS=$crs" +
      "&SUBSET=x($west,${west + span})&SUBSET=y(${north - span},$north)" +
      "&SCALESIZE=x($SIZE),y($SIZE)"
    val tiff = fetch(chain, url) ?: return null
    val heights = decodeHeights(tiff) ?: return null
    return if (fillGaps(heights)) heights else null
  }

  /** Reads the single-band float GeoTIFF the service returns (deflate, predictor 3). */
  private fun decodeHeights(tiff: ByteArray): FloatArray? {
    val data = ByteBuffer.wrap(tiff).order(ByteOrder.LITTLE_ENDIAN)
    if (tiff.size < 8 || tiff[0] != 'I'.code.toByte()) return null
    val directory = data.getInt(4)
    val tags = HashMap<Int, LongArray>()
    for (entry in 0 until data.getShort(directory).toInt()) {
      val at = directory + 2 + entry * 12
      val type = data.getShort(at + 2).toInt()
      if (type != 3 && type != 4) continue
      val count = data.getInt(at + 4)
      val width = if (type == 3) 2 else 4
      val start = if (count * width <= 4) at + 8 else data.getInt(at + 8)
      tags[data.getShort(at).toInt() and 0xffff] = LongArray(count) {
        if (type == 3) (data.getShort(start + it * 2).toInt() and 0xffff).toLong()
        else data.getInt(start + it * 4).toLong()
      }
    }
    val width = tags[256]?.get(0)?.toInt() ?: return null
    val height = tags[257]?.get(0)?.toInt() ?: return null
    val offsets = tags[273] ?: return null
    val counts = tags[279] ?: return null
    val rowsPerStrip = tags[278]?.get(0)?.toInt() ?: height
    if (width != SIZE || height != SIZE || tags[259]?.get(0) != 8L || tags[317]?.get(0) != 3L) {
      return null
    }
    val heights = FloatArray(width * height)
    val rowBytes = width * 4
    for ((strip, offset) in offsets.withIndex()) {
      val first = strip * rowsPerStrip
      val rows = min(rowsPerStrip, height - first)
      val raw = ByteArray(rows * rowBytes)
      val inflater = Inflater()
      inflater.setInput(tiff, offset.toInt(), counts[strip].toInt())
      var filled = 0
      while (filled < raw.size && !inflater.finished()) {
        val n = inflater.inflate(raw, filled, raw.size - filled)
        if (n == 0) break
        filled += n
      }
      inflater.end()
      for (row in 0 until rows) {
        val start = row * rowBytes
        for (i in start + 1 until start + rowBytes) raw[i] = (raw[i] + raw[i - 1]).toByte()
        for (p in 0 until width) {
          var bits = 0
          for (plane in 0 until 4) bits = (bits shl 8) or (raw[start + plane * width + p].toInt() and 0xff)
          heights[(first + row) * width + p] = java.lang.Float.intBitsToFloat(bits)
        }
      }
    }
    return heights
  }

  /** Fills holes (water, and buildings in the ground model) from neighbours. */
  private fun fillGaps(heights: FloatArray): Boolean {
    fun valid(h: Float) = h > -1000f && h < 10000f
    if (heights.none(::valid)) return false
    fun sweep(start: Int, step: Int) {
      var last = Float.NaN
      for (n in 0 until SIZE) {
        val i = start + n * step
        if (valid(heights[i])) last = heights[i] else if (!last.isNaN()) heights[i] = last
      }
    }
    for (row in 0 until SIZE) {
      sweep(row * SIZE, 1)
      sweep(row * SIZE + SIZE - 1, -1)
    }
    for (column in 0 until SIZE) {
      sweep(column, SIZE)
      sweep((SIZE - 1) * SIZE + column, -SIZE)
    }
    return true
  }

  /** The matching part of the coarser worldwide Mapterhorn terrain. */
  private fun terrain(chain: Interceptor.Chain, z: Int, x: Int, y: Int): FloatArray? {
    for (level in listOf(min(z - 1, 16), 14).distinct()) {
      if (level < 0 || level >= z) continue
      val scale = 1 shl (z - level)
      val bytes = fetch(chain, "$TERRAIN/$level/${x / scale}/${y / scale}.webp") ?: continue
      val source = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: continue
      val side = source.width
      val pixels = IntArray(side * source.height)
      source.getPixels(pixels, 0, side, 0, 0, side, source.height)
      val values = FloatArray(pixels.size) {
        val c = pixels[it]
        Color.red(c) * 256f + Color.green(c) + Color.blue(c) / 256f - 32768f
      }
      return sample(values, side, (x % scale).toFloat() / scale, (y % scale).toFloat() / scale, 1f / scale)
    }
    return null
  }

  /** Bilinear resampling of the square at (`left`, `top`), `part` wide, as fractions. */
  private fun sample(values: FloatArray, side: Int, left: Float, top: Float, part: Float): FloatArray {
    val step = part * side / SIZE
    return FloatArray(SIZE * SIZE) {
      val sx = (left * side + (it % SIZE + 0.5f) * step - 0.5f).coerceIn(0f, side - 1f)
      val sy = (top * side + (it / SIZE + 0.5f) * step - 0.5f).coerceIn(0f, side - 1f)
      val x0 = floor(sx).toInt()
      val y0 = floor(sy).toInt()
      val x1 = min(x0 + 1, side - 1)
      val y1 = min(y0 + 1, side - 1)
      val fx = sx - x0
      val fy = sy - y0
      val upper = values[y0 * side + x0] * (1 - fx) + values[y0 * side + x1] * fx
      val lower = values[y1 * side + x0] * (1 - fx) + values[y1 * side + x1] * fx
      upper * (1 - fy) + lower * fy
    }
  }

  private fun terrarium(heights: FloatArray, exaggeration: Float): ByteArray {
    val pixels = IntArray(heights.size) {
      val value = heights[it] * exaggeration + 32768f
      val whole = floor(value).toInt()
      Color.rgb(whole / 256, whole % 256, ((value - whole) * 256).toInt())
    }
    return png(Bitmap.createBitmap(pixels, SIZE, SIZE, Bitmap.Config.ARGB_8888))
  }

  private companion object {
    const val RELIEF_HOST = "relief.invalid"
    const val TERRAIN = "https://tiles.mapterhorn.com"
    const val SIZE = 256
    const val ORIGIN = 20037508.342789244
    const val LIDAR_MIN_ZOOM = 15
    const val LIDAR_EXAGGERATION = 2f
    const val BLANK_TILE_BYTES = 1700
    const val SEED = 254
    const val GROW = 250
    const val FRINGE = 160
    const val FRINGE_WIDTH = 4
    const val MIN_WHITE = 64
    val PNG: MediaType = "image/png".toMediaType()

    fun png(bitmap: Bitmap): ByteArray =
      ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()

    val transparentTile: ByteArray by lazy {
      png(Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888))
    }
  }
}
