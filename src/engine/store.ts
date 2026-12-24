export type Product = { id: string; name: string; category: string; priceCents: number; stock: number; version: number }
export type OrderLine = { productId: string; quantity: number }
export type OrderRow = { id: string; userId: string; status: 'pending' | 'shipped' | 'cancelled'; totalCents: number; items: OrderLine[]; createdAt: string }
export type Store = {
  products: Product[]
  orders: OrderRow[]
  users: { id: string; name: string }[]
  reviews: { id: string; productId: string; userId: string; rating: number; body: string }[]
  idempotency: Map<string, { fingerprint: string; response: { status: number; headers: Record<string, string>; body: unknown } }>
  usage: Map<string, { start: number; count: number }>
}

const CATALOG: [string, string, number, number][] = [
  ['Copper kettle', 'kitchen', 3490, 12], ['Cast-iron pan', 'kitchen', 5250, 7], ['Chef knife', 'kitchen', 7900, 0], ['Clay teapot', 'kitchen', 2875, 30],
  ['Olive-wood board', 'kitchen', 3100, 18], ['Reading lamp', 'lighting', 5900, 9], ['Paper lantern', 'lighting', 1450, 40], ['Desk lamp', 'lighting', 4400, 3],
  ['Solar string lights', 'lighting', 1999, 55], ['Floor lamp', 'lighting', 12900, 2], ['Linen throw', 'textiles', 4600, 21], ['Capulana cushion', 'textiles', 2200, 34],
  ['Wool blanket', 'textiles', 8900, 6], ['Cotton towel set', 'textiles', 3300, 25], ['Woven basket', 'storage', 2600, 14], ['Oak shelf', 'storage', 9800, 4],
  ['Glass jar trio', 'storage', 1700, 48], ['Rolling cart', 'storage', 7400, 5], ['Garden stool', 'garden', 5600, 11], ['Watering can', 'garden', 1850, 27],
  ['Herb planter', 'garden', 2400, 19], ['Rain gauge', 'garden', 1200, 33], ['Pruning shears', 'garden', 2990, 8], ['Fire bowl', 'garden', 14500, 1],
]

export function createStore(): Store {
  return {
    products: CATALOG.map(([name, category, priceCents, stock], i) => ({ id: `prd_${i + 1}`, name, category, priceCents, stock, version: 1 })),
    users: [{ id: 'usr_ana', name: 'Ana' }, { id: 'usr_rui', name: 'Rui' }, { id: 'usr_admin', name: 'Store admin' }],
    orders: [
      { id: 'ord_1001', userId: 'usr_ana', status: 'pending', totalCents: 9390, items: [{ productId: 'prd_1', quantity: 1 }, { productId: 'prd_6', quantity: 1 }], createdAt: '2026-12-01T09:12:00Z' },
      { id: 'ord_1002', userId: 'usr_rui', status: 'shipped', totalCents: 2900, items: [{ productId: 'prd_7', quantity: 2 }], createdAt: '2026-12-02T15:40:00Z' },
      { id: 'ord_1003', userId: 'usr_ana', status: 'shipped', totalCents: 4600, items: [{ productId: 'prd_11', quantity: 1 }], createdAt: '2026-12-05T11:05:00Z' },
    ],
    reviews: [
      { id: 'rev_1', productId: 'prd_1', userId: 'usr_ana', rating: 5, body: 'Boils fast, looks great.' },
      { id: 'rev_2', productId: 'prd_1', userId: 'usr_rui', rating: 4, body: 'Handle gets warm.' },
      { id: 'rev_3', productId: 'prd_2', userId: 'usr_rui', rating: 5, body: 'Heavy in the good way.' },
      { id: 'rev_4', productId: 'prd_3', userId: 'usr_ana', rating: 3, body: 'Needs sharpening on arrival.' },
      { id: 'rev_5', productId: 'prd_4', userId: 'usr_ana', rating: 4, body: 'Lovely glaze.' },
    ],
    idempotency: new Map(),
    usage: new Map(),
  }
}
