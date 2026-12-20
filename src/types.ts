export type Point = [number, number]
export type Paths = Point[][]
export type Dimensions = [number, number, number]
export type Kind = 'Лист' | 'Доска' | 'Кругляк' | 'Профиль'
export type Shape = 'Контур' | 'Круг' | 'Прямоугольник'
export type NumericInput = number | string
export type Format = [NumericInput, NumericInput, NumericInput]
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface Part {
  id: string
  name: string
  shape: Shape
  w: NumericInput
  h: NumericInput
  q: NumericInput
  rotate?: boolean
  angle?: NumericInput | null
  instanceAngles?: Record<number, number | null>
  contour?: Paths
  edges?: number
  edgeMM?: number
}
export interface PlacedPart extends Rect {
  id: string
  uid: string
  label: string
  circle?: boolean
  contour?: Paths | null
  rotate?: boolean
  turned?: boolean
  angle?: number | null
}
export interface Board {
  id: string
  w: number
  h: number
  parts: PlacedPart[]
  stock?: boolean
  disc?: boolean
  contour?: Paths | null
  cuts: [number, number, number, number][]
  signature: string
  used: number
  free: Rect[]
  fill?: number
  changed?: boolean
}
export interface Stock {
  id: string
  mat: string
  kind: Kind
  w: number
  h: number
  t: number
  shape?: Shape
  contour?: Paths | null
  slot?: string
  reserved?: boolean
}
// Keep the accepted geometry with the order, even after the stock is reused.
export interface AcceptedPiece extends Rect {
  id: string
  boardId: string
  slot: string
  contour?: Paths
  circle?: boolean
}
export interface CalculationInput {
  kind: Kind
  material: string
  w: NumericInput
  h: NumericInput
  t: NumericInput
  k: NumericInput
  m: NumericInput
  parts: Part[]
  inventory: Stock[]
  purchase?: { w: number; h: number } | null
  source?: string | null
  positions?: Record<string, { signature: string; coords: Record<string, Pick<Rect, 'x' | 'y'>> }>
  manualBase?: { key: string; boards: Board[] } | null
  optimizedKey?: string
  completed?: { boards: Board[]; at: string; returns: string[]; accepted?: AcceptedPiece[] }
  minRemnant?: number
  returnPercent?: number
  price?: number
}
export interface Metrics {
  count: number
  credit: number
  small: number
  scrap: number
  total: number
  used: number
  buy: number
  loss: number
  eff: number
  cost: number
  edgeMeters: number
}
export type ReturnContours = Record<string, Paths[]>

export interface Calculation {
  returnsByBoard?: ReturnContours
  usageByBoard?: Record<string, Pick<Metrics, 'total' | 'used' | 'credit'>>
  boards: Board[]
  actual?: Metrics
  error?: string
}

export interface Order extends Omit<CalculationInput, 'inventory'> {
  name: string
  blankFormats?: Partial<Record<Kind, Format>>
}
export interface ShopState extends Order {
  inventory: Stock[]
  projects: Order[]
  emptyCatalog?: true
}
export function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason)
}
