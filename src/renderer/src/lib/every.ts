// Supabase's API hands back 1,000 rows a request at most, and says nothing about the rest. So a list
// that can grow is read a page at a time until a short page says that was all. The pages need one
// fixed order to line up, so the table's own key is added after any order the query asks for.
// PAGE must not be more than the project's Max rows (Settings › API), which is 1,000 unless changed.
const PAGE = 1000
type Rows<T> = { data: T[] | null; error: { message: string; code?: string } | null }
interface Paged<T> {
  order(column: string): Paged<T>
  range(from: number, to: number): PromiseLike<Rows<T>>
}
export async function every<T>(read: () => Paged<T>, ...keys: string[]): Promise<Rows<T>> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    let query = read()
    for (const key of keys.length ? keys : ['id']) query = query.order(key)
    const { data, error } = await query.range(from, from + PAGE - 1)
    if (error) return { data: null, error }
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE) return { data: rows, error: null }
  }
}
