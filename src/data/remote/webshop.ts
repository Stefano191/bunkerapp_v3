import { z } from 'zod';

import { formatNumber } from '@/i18n/format';
import { i18n } from '@/i18n/instance';

import { ApiError, type RemoteApi } from './api';
import { htmlToText } from './mappers';

const text = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => htmlToText(String(v ?? '')));
const raw = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => String(v ?? '').trim());
const id = z.coerce.number().int().positive();
const quantity = z.coerce.number().int().nonnegative().catch(0);
/** Euros as the server sends them; a missing or unreadable price is an error, never zero. */
const money = z
  .union([z.number(), z.string().trim().min(1)])
  .transform(Number)
  .pipe(z.number().nonnegative());

/** All amounts are handled as whole cents, so sums are exact. */
export const toCents = (euros: number) => Math.round(euros * 100);

export const formatCents = (cents: number) =>
  formatNumber(cents / 100, { style: 'currency', currency: 'EUR' });

/** Dutch text for Dutch, English for every other language, as far as the server has it. */
export const localized = (language: string, dutch: string, english: string) =>
  language.startsWith('nl') ? dutch || english : english || dutch;

// --- Catalogue

const categorySchema = z
  .object({
    id,
    category_name: text,
    category_name_en: text,
    category_description: text,
    category_description_en: text,
    category_icon: raw,
    number_of_items: quantity,
  })
  .transform((c) => ({
    id: c.id,
    name: c.category_name,
    nameEn: c.category_name_en,
    description: c.category_description,
    descriptionEn: c.category_description_en,
    icon: c.category_icon,
    itemCount: c.number_of_items,
  }));

const itemSchema = z
  .object({
    id,
    name: text,
    name_en: text,
    description: text,
    description_en: text,
    price: money,
    stock: quantity,
    image: raw,
    category_id: id.nullable().catch(null),
    war: raw,
    builder: raw,
  })
  .transform((i) => ({
    id: i.id,
    name: i.name,
    nameEn: i.name_en,
    description: i.description,
    descriptionEn: i.description_en,
    priceCents: toCents(i.price),
    stock: i.stock,
    image: i.image,
    categoryId: i.category_id,
    war: i.war,
    builder: i.builder,
  }));

export type Category = z.output<typeof categorySchema>;
export type Item = z.output<typeof itemSchema>;

export const fetchCategories = (api: RemoteApi): Promise<Category[]> =>
  api.get('webshop/categories', categorySchema.array());

export const fetchItems = (api: RemoteApi): Promise<Item[]> =>
  api.get('webshop/items', itemSchema.array());

export function itemImageUrl(api: RemoteApi, image: string): string | undefined {
  if (!image) return undefined;
  return api.imageUrl(`webshop_pictures/${image.split('/').map(encodeURIComponent).join('/')}`);
}

// --- Cart

const cartSchema = z
  .object({
    order: z
      .object({
        id,
        mollie_status: raw,
        started_payment_process: z.unknown(),
        mollie_order_link: raw,
      })
      .nullish(),
    items: z.array(
      z.object({
        item_id: id,
        amount: quantity,
        order_price: money,
        item_details: itemSchema.nullish().catch(null),
      }),
    ),
    delivery_price: money,
  })
  .nullish();

export type CartLine = { itemId: number; amount: number; unitCents: number; item: Item | null };

export type Cart = {
  orderId: number | null;
  /** Set while a started payment for this order has not reached a final status. */
  paymentUrl: string | null;
  shippingCents: number;
  lines: CartLine[];
};

const FINAL_STATUSES = ['paid', 'canceled', 'expired', 'failed'];

/** Only secure web addresses are ever opened as a payment page. */
export const isPaymentUrl = (url: string) => /^https:\/\/[^\s]+$/i.test(url);

function toCart(data: z.output<typeof cartSchema>): Cart | null {
  if (!data) return null;
  const order = data.order;
  const pending =
    !!order &&
    !!order.started_payment_process &&
    !FINAL_STATUSES.includes(order.mollie_status) &&
    isPaymentUrl(order.mollie_order_link);
  return {
    orderId: order?.id ?? null,
    paymentUrl: pending ? order.mollie_order_link : null,
    shippingCents: toCents(data.delivery_price),
    lines: data.items.map((line) => ({
      itemId: line.item_id,
      amount: line.amount,
      unitCents: toCents(line.order_price),
      item: line.item_details ?? null,
    })),
  };
}

export function cartTotals(cart: Cart) {
  const count = cart.lines.reduce((sum, line) => sum + line.amount, 0);
  const subtotalCents = cart.lines.reduce((sum, line) => sum + line.unitCents * line.amount, 0);
  const shippingCents = cart.shippingCents;
  return { count, subtotalCents, shippingCents, totalCents: subtotalCents + shippingCents };
}

export const allInStock = (cart: Cart) =>
  cart.lines.every(({ item, amount }) => !!item && item.stock > 0 && item.stock >= amount);

/**
 * Some replies are not JSON (an empty body, or a bare word), which `api.get` cannot
 * read. `tileHeaders` holds the session's authorization header.
 */
async function getText(api: RemoteApi, path: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${api.service}/${path}`, { headers: api.tileHeaders });
  } catch {
    throw new ApiError(i18n.t('app.errors.unreachable'));
  }
  if (!response.ok) {
    throw new ApiError(i18n.t('app.errors.status', { status: response.status }), response.status);
  }
  return (await response.text()).trim();
}

export async function fetchCart(api: RemoteApi): Promise<Cart | null> {
  // The server answers 404 "Shopping cart not found" while the cart is empty.
  const body = await getText(api, 'webshop/get_shopping_cart').catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return '';
    throw error;
  });
  if (!body) return null;
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw new ApiError(i18n.t('app.errors.unreadable'));
  }
  const result = cartSchema.safeParse(json);
  if (!result.success) throw new ApiError(i18n.t('app.errors.format'));
  return toCart(result.data);
}

export const addToCart = (api: RemoteApi, itemId: number) =>
  api.send('POST', 'webshop/add_to_shopping_cart', { itemId, type: 'add' });

export const changeCartAmount = (api: RemoteApi, itemId: number, type: 'plus' | 'minus') =>
  api.send('POST', 'webshop/update_shopping_cart_amount', { itemId, type });

export const removeFromCart = (api: RemoteApi, itemId: number) =>
  api.send('POST', 'webshop/remove_from_shopping_cart', { itemId });

/** The server refuses a change with a client error when there is not enough stock. */
export const isRefusal = (error: unknown) =>
  error instanceof ApiError &&
  error.status !== undefined &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 401;

// --- Delivery

export const DELIVERY_COUNTRIES = ['nl', 'be', 'de'] as const;

export type PersonalData = {
  firstname: string;
  lastname: string;
  phone: string;
  address: string;
  housenumber: string;
  housenumber_ext: string;
  postalcode: string;
  city: string;
  country: string;
};

const userSchema = z.object({
  email: raw,
  firstname: raw,
  lastname: raw,
  phone: raw,
  address: raw,
  housenumber: raw,
  housenumber_ext: raw,
  postalcode: raw,
  city: raw,
  country: raw,
});

export const fetchPersonalData = (api: RemoteApi): Promise<PersonalData & { email: string }> =>
  api.get('user/get_other_user_data', userSchema);

/** Trims input and strips the spaces and dashes people type in phone numbers. */
export function cleanPersonalData(data: PersonalData): PersonalData {
  return {
    firstname: data.firstname.trim(),
    lastname: data.lastname.trim(),
    phone: data.phone.replace(/[\s-]/g, ''),
    address: data.address.trim(),
    housenumber: data.housenumber.trim(),
    housenumber_ext: data.housenumber_ext.trim(),
    postalcode: data.postalcode.trim(),
    city: data.city.trim(),
    country: data.country,
  };
}

export function invalidFields(data: PersonalData): (keyof PersonalData)[] {
  const clean = cleanPersonalData(data);
  const minimum: Record<keyof PersonalData, number> = {
    firstname: 2,
    lastname: 2,
    phone: 5,
    address: 2,
    housenumber: 1,
    housenumber_ext: 0,
    postalcode: 4,
    city: 2,
    country: 2,
  };
  return (Object.keys(minimum) as (keyof PersonalData)[]).filter(
    (field) =>
      clean[field].length < minimum[field] ||
      (field === 'phone' && !/^\d+$/.test(clean.phone)) ||
      (field === 'country' && !(DELIVERY_COUNTRIES as readonly string[]).includes(clean.country)),
  );
}

export function savePersonalData(api: RemoteApi, data: PersonalData) {
  const clean = cleanPersonalData(data);
  return api.send('POST', 'user/update_personal_data', {
    ...clean,
    // The server stores "no addition" as null.
    housenumber_ext: clean.housenumber_ext || null,
  });
}

const addressSchema = z.object({
  city: raw,
  postalCode: raw,
  streetName: raw,
  houseNumber: raw,
  houseNumberAddition: raw,
  formattedAddress: z.array(z.string()).catch([]),
});

export type AddressMatch = z.output<typeof addressSchema>;

export function checkPostalCode(
  api: RemoteApi,
  postalcode: string,
  housenumber: string,
  addition?: string,
): Promise<AddressMatch[]> {
  const parts = [postalcode.replace(/\s/g, '').toUpperCase(), housenumber.trim(), addition?.trim()];
  const path = parts
    .filter((part): part is string => !!part)
    .map(encodeURIComponent)
    .join('/');
  return api.get(`webshop/delivery/check_postal_code/${path}`, addressSchema.array());
}

export const saveDeliveryData = (api: RemoteApi, address: AddressMatch) =>
  api.send('POST', 'webshop/delivery/save_delivery_data', address);

const deliveryTimesSchema = z.object({
  Timeframes: z.object({
    Timeframe: z.array(
      z.object({
        Date: raw,
        Timeframes: z.object({
          TimeframeTimeframe: z.array(z.object({ From: raw, To: raw })).catch([]),
        }),
      }),
    ),
  }),
});

export type DeliveryDay = { date: string; windows: { from: string; to: string }[] };

export async function fetchDeliveryTimes(api: RemoteApi): Promise<DeliveryDay[]> {
  const { Timeframes } = await api.get('webshop/delivery/get_delivery_times', deliveryTimesSchema);
  return Timeframes.Timeframe.map((day) => ({
    date: day.Date,
    windows: day.Timeframes.TimeframeTimeframe.map((w) => ({ from: w.From, to: w.To })),
  }));
}

// --- Checkout

const checkoutSchema = z.object({ orderId: id, paymentUrl: z.string().refine(isPaymentUrl) });

export type Checkout = z.output<typeof checkoutSchema>;

/** Creates the order and its payment. Although it is a GET, call it only on explicit request. */
export const checkout = (api: RemoteApi): Promise<Checkout> =>
  api.get('webshop/checkout', checkoutSchema);

export type PaymentState = 'paid' | 'failed' | 'waiting';

export async function fetchPaymentState(api: RemoteApi, orderId: number): Promise<PaymentState> {
  const status = (await getText(api, `webshop/check_payment_status/${orderId}`))
    .replace(/^"|"$/g, '')
    .toLowerCase();
  if (status === 'paid') return 'paid';
  return FINAL_STATUSES.includes(status) ? 'failed' : 'waiting';
}
