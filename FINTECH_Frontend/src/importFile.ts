import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

const COLUMNS = [
  ['name', 'prospect', 'customer'],
  ['mobile', 'phone', 'contact', 'whatsapp'],
  ['email', 'e-mail', 'mail'],
  ['city', 'location', 'town'],
  ['line', 'product', 'lob', 'insurance'],
]

export async function readLeadFile(file: File): Promise<string> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || file.type === 'text/csv') return toImportText(parseCsv(await file.text()))
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) return toImportText(await readExcel(file))
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return toImportText(await readPdf(file))
  throw new Error('Use an Excel, CSV, or PDF file.')
}

function toImportText(rows: string[][]): string {
  const lines = alignColumns(rows)
    .map((row) => row.map((cell) => cell.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()))
    .filter((row) => row[0] || row[1])
    .map((row) => row.join(', '))
  if (lines.length === 0) {
    throw new Error('No lead rows in that file. Use columns name, mobile, email, city, and line.')
  }
  return lines.join('\n')
}

function alignColumns(rows: string[][]): string[][] {
  const header = rows[0]?.map((cell) => cell.trim().toLowerCase()) ?? []
  const indexes = COLUMNS.map((names) => header.findIndex((cell) => names.some((name) => cell === name || cell.includes(name))))
  const headered = indexes[0] >= 0 && indexes.filter((index) => index >= 0).length >= 3
  const source = headered ? rows.slice(1) : rows
  if (!headered) return source.map((row) => pad(row.slice(0, 5)))
  return source.map((row) => indexes.map((index) => (index >= 0 ? (row[index] ?? '') : '')))
}

function pad(row: string[]): string[] {
  return [row[0] ?? '', row[1] ?? '', row[2] ?? '', row[3] ?? '', row[4] ?? '']
}

function parseCsv(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < cleaned.length; i += 1) {
    const char = cleaned[i]
    if (quoted) {
      if (char === '"') {
        if (cleaned[i + 1] === '"') {
          current += '"'
          i += 1
        } else quoted = false
      } else current += char
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') {
      row.push(current.trim())
      current = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && cleaned[i + 1] === '\n') i += 1
      row.push(current.trim())
      if (row.some(Boolean)) rows.push(row)
      row = []
      current = ''
    } else current += char
  }
  row.push(current.trim())
  if (row.some(Boolean)) rows.push(row)
  return rows
}

function cellText(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value))
  if (value == null) return ''
  return String(value).trim()
}

async function readExcel(file: File): Promise<string[][]> {
  const XLSX = await import('xlsx')
  const book = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  for (const name of book.SheetNames) {
    const sheet = book.Sheets[name]
    if (!sheet) continue
    const table = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' }) as unknown[][]
    const rows = table.map((row) => (Array.isArray(row) ? row.map(cellText) : [])).filter((row) => row.some(Boolean))
    if (rows.length) return rows
  }
  return []
}

type Glyph = { str: string; x: number; y: number; width: number }

async function readPdf(file: File): Promise<string[][]> {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist')
  GlobalWorkerOptions.workerSrc = workerUrl
  const data = new Uint8Array(await file.arrayBuffer())
  const doc = await getDocument({ data }).promise
  const glyphs: Glyph[] = []
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber)
    const content = await page.getTextContent()
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue
      glyphs.push({
        str: item.str,
        x: Number(item.transform[4]),
        y: Number(item.transform[5]) - (pageNumber - 1) * 2000,
        width: item.width,
      })
    }
  }
  if (glyphs.length === 0) throw new Error('This PDF has no text. Use Excel or CSV, or paste the rows.')
  return glyphsToRows(glyphs)
}

function glyphsToRows(glyphs: Glyph[]): string[][] {
  const sorted = [...glyphs].sort((a, b) => b.y - a.y || a.x - b.x)
  const lines: Glyph[][] = []
  for (const glyph of sorted) {
    const line = lines.find((group) => Math.abs(group[0].y - glyph.y) <= 2)
    if (line) line.push(glyph)
    else lines.push([glyph])
  }
  return lines.map((line) => {
    const ordered = [...line].sort((a, b) => a.x - b.x)
    const cells: string[] = []
    let current = ordered[0].str
    let end = ordered[0].x + ordered[0].width
    for (const glyph of ordered.slice(1)) {
      const gap = glyph.x - end
      if (gap > 8) {
        cells.push(current.trim())
        current = glyph.str
      } else current += (gap > 1.5 ? ' ' : '') + glyph.str
      end = Math.max(end, glyph.x + glyph.width)
    }
    cells.push(current.trim())
    if (cells.length === 1 && cells[0].includes(',')) return parseCsv(cells[0])[0] ?? cells
    return cells
  })
}
