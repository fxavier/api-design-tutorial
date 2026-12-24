import type { ReactNode } from 'react'

const KW = /^(?:abstract|as|async|await|break|case|catch|class|const|continue|default|defer|do|else|enum|export|extends|false|final|finally|for|func|function|if|implements|import|in|input|instanceof|interface|let|map|message|mutation|new|nil|null|optional|package|private|protected|public|query|range|record|repeated|return|returns|rpc|select|service|static|stream|string|struct|subscription|switch|syntax|this|throw|throws|true|try|type|var|void|while|SELECT|FROM|WHERE|AND|OR|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|INDEX|UNIQUE|PRIMARY|KEY|NOT|NULL|ON|CONFLICT|DO|NOTHING|RETURNING|ORDER|BY|LIMIT|BEGIN|COMMIT|BETWEEN|FOR|SKIP|LOCKED|DEFAULT|int64|bool|int32|int|long|boolean)$/
const HASH = new Set(['yaml', 'graphql', 'bash', 'http', 'python', 'properties'])
const SLASH = new Set(['java', 'go', 'ts', 'proto', 'js'])

export function highlight(code: string, lang: string): ReactNode[] {
  if (lang === 'text') return [code]
  const comment = HASH.has(lang) ? '#[^\\n]*' : SLASH.has(lang) ? '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/' : lang === 'sql' ? '--[^\\n]*' : '(?!)'
  const src = [
    `(?<c>${comment})`,
    `(?<s>"""[\\s\\S]*?"""|"(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.)*'|\`[^\`]*\`)`,
    lang === 'http' ? '(?<m>^(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|QUERY)\\b)|(?<k>^HTTP\\/[\\d.]+ \\d{3}.*$|^[A-Z][A-Za-z-]+(?=:))' : lang === 'yaml' || lang === 'properties' ? '(?<k>^[ \\t-]*[\\w$./{}-]+(?=[:=]))' : '(?<a>@\\w+)|(?<w>[A-Za-z_]\\w*)',
    '(?<n>\\b\\d[\\d_.]*\\b)',
  ].join('|')
  const re = new RegExp(src, 'gm')
  const out: ReactNode[] = []
  let at = 0
  for (const m of code.matchAll(re)) {
    const g = m.groups!
    const cls = g.c !== undefined ? 'tok-c' : g.s !== undefined ? 'tok-s' : g.m ? 'tok-m' : g.k ? 'tok-k' : g.a ? 'tok-k' : g.n ? 'tok-n' : g.w && KW.test(g.w) ? 'tok-k' : ''
    if (!cls) continue
    out.push(code.slice(at, m.index), <span key={m.index} className={cls}>{m[0]}</span>)
    at = m.index + m[0].length
  }
  out.push(code.slice(at))
  return out
}
