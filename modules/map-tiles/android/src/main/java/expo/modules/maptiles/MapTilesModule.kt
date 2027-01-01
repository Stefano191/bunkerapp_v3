package expo.modules.maptiles

import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.ReactContext
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import okhttp3.Dispatcher
import okhttp3.OkHttpClient
import org.maplibre.android.module.http.HttpRequestUtil
import org.maplibre.reactnative.modules.MLRNTransformRequestModule
import org.maplibre.reactnative.modules.TransformRequestInterceptor

class MapTilesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MapTiles")

    // Replaces the map's HTTP client, keeping MapLibre React Native's own interceptor.
    AsyncFunction("install") { referer: String ->
      // Adding a header makes that library set up its client. Its setup is queued on
      // this thread, so the replacement below is queued after it and is not undone.
      (appContext.reactContext as? ReactContext)
        ?.getNativeModule(MLRNTransformRequestModule::class.java)
        ?.addHeader("pdok-referer", "^https://service\\.pdok\\.nl/", "Referer", referer)
      Handler(Looper.getMainLooper()).post {
        val dispatcher = Dispatcher()
        dispatcher.maxRequestsPerHost = 20
        HttpRequestUtil.setOkHttpClient(
          OkHttpClient.Builder()
            .addInterceptor(TransformRequestInterceptor.INSTANCE)
            .addInterceptor(TileInterceptor(referer))
            .dispatcher(dispatcher)
            .build()
        )
      }
    }.runOnQueue(Queues.MAIN)
  }
}
