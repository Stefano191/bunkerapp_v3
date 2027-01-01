import { createRemoteApi } from '@/data/remote/api';
import {
  addToCart,
  allInStock,
  cartTotals,
  changeCartAmount,
  checkPostalCode,
  fetchCart,
  fetchPaymentState,
  invalidFields,
  removeFromCart,
  savePersonalData,
} from '@/data/remote/webshop';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

/** An API whose every request is answered by a mock; nothing leaves the machine. */
function mockApi(body = '', status = 200) {
  const fetchImpl = jest.fn<Promise<Response>, [string, RequestInit?]>(
    async () =>
      ({
        ok: status < 400,
        status,
        json: async () => JSON.parse(body),
        text: async () => body,
      }) as Response,
  );
  globalThis.fetch = fetchImpl as unknown as typeof fetch;
  const api = createRemoteApi({ baseUrl: 'https://api.test', token: 'token' });
  const sent = () =>
    fetchImpl.mock.calls.map(([url, init]) => ({
      url: url.replace('https://api.test/location_service/api/', ''),
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    }));
  return { api, fetchImpl, sent };
}

// Synthetic cart in the server's shape.
const CART = {
  order: {
    id: 42,
    mollie_status: 'open',
    started_payment_process: '2026-01-01T10:00:00Z',
    mollie_order_link: 'https://pay.test/42',
  },
  items: [
    { item_id: 1, amount: 3, order_price: 0.1, item_details: { id: 1, price: 0.1, stock: 3 } },
    { item_id: 2, amount: 2, order_price: '19.99', item_details: { id: 2, price: 1, stock: 5 } },
  ],
  delivery_price: 4.95,
};

test('adds up a cart in whole cents', async () => {
  const cart = (await fetchCart(mockApi(JSON.stringify(CART)).api))!;

  expect(cartTotals(cart)).toEqual({
    count: 5,
    subtotalCents: 4028,
    shippingCents: 495,
    totalCents: 4523,
  });
  expect(allInStock(cart)).toBe(true);
  expect(allInStock({ ...cart, lines: [{ ...cart.lines[0], amount: 4 }] })).toBe(false);
});

test('only offers a payment page that is started, unfinished and secure', async () => {
  const urlFor = async (order: object) =>
    (await fetchCart(mockApi(JSON.stringify({ ...CART, order: { ...CART.order, ...order } })).api))!
      .paymentUrl;

  await expect(urlFor({})).resolves.toBe('https://pay.test/42');
  await expect(urlFor({ started_payment_process: null })).resolves.toBeNull();
  await expect(urlFor({ mollie_status: 'expired' })).resolves.toBeNull();
  await expect(urlFor({ mollie_order_link: 'javascript:alert(1)' })).resolves.toBeNull();
});

test('reads an empty cart reply and refuses a cart without prices', async () => {
  await expect(fetchCart(mockApi('').api)).resolves.toBeNull();
  const broken = { ...CART, delivery_price: null };
  await expect(fetchCart(mockApi(JSON.stringify(broken)).api)).rejects.toThrow('unexpected format');
});

test('builds the cart change requests', async () => {
  const { api, sent } = mockApi();

  await addToCart(api, 5);
  await changeCartAmount(api, 5, 'minus');
  await removeFromCart(api, 5);

  expect(sent()).toEqual([
    { url: 'webshop/add_to_shopping_cart', method: 'POST', body: { itemId: 5, type: 'add' } },
    {
      url: 'webshop/update_shopping_cart_amount',
      method: 'POST',
      body: { itemId: 5, type: 'minus' },
    },
    { url: 'webshop/remove_from_shopping_cart', method: 'POST', body: { itemId: 5 } },
  ]);
});

test('builds delivery requests from cleaned input', async () => {
  const { api, sent } = mockApi('[]');
  const data = {
    firstname: ' Test ',
    lastname: 'Person',
    phone: '06 1234-5678',
    address: 'Street',
    housenumber: '1',
    housenumber_ext: ' ',
    postalcode: '1000',
    city: 'Ede',
    country: 'be',
  };

  expect(invalidFields(data)).toEqual([]);
  expect(invalidFields({ ...data, phone: 'none!', country: 'fr' })).toEqual(['phone', 'country']);

  await checkPostalCode(api, '1234 ab', '12', 'a/b');
  await checkPostalCode(api, '1234AB', '12', '');
  await savePersonalData(api, data);

  expect(sent().map((r) => r.url)).toEqual([
    'webshop/delivery/check_postal_code/1234AB/12/a%2Fb',
    'webshop/delivery/check_postal_code/1234AB/12',
    'user/update_personal_data',
  ]);
  expect(sent()[2].body).toEqual({
    ...data,
    firstname: 'Test',
    phone: '0612345678',
    housenumber_ext: null,
  });
});

test('reads the payment status as a bare or quoted word', async () => {
  const bare = mockApi('paid');
  await expect(fetchPaymentState(bare.api, 42)).resolves.toBe('paid');
  expect(bare.fetchImpl).toHaveBeenCalledWith(
    'https://api.test/location_service/api/webshop/check_payment_status/42',
    { headers: { Authorization: 'token' } },
  );
  await expect(fetchPaymentState(mockApi('"open"').api, 42)).resolves.toBe('waiting');
  await expect(fetchPaymentState(mockApi('canceled').api, 42)).resolves.toBe('failed');
  await expect(fetchPaymentState(mockApi('', 500).api, 42)).rejects.toThrow('500');
});
