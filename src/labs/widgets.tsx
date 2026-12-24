import type { ComponentType } from 'react'
import { GraphqlConsole, RestConsole } from './ApiConsole.tsx'
import { JwtTool, OauthTool, PolicyTool, RefreshTool } from './AuthLab.tsx'
import { AmqpTool, ChooserTool, ProtobufTool, RealtimeTool, TransportTool } from './ProtocolLab.tsx'
import { CorsTool, CsrfTool, LimiterTool, SqliTool, XssTool } from './SecurityLab.tsx'
import { BudgetTool, PagingTool, RetryTool } from './OpsTools.tsx'

export const WIDGETS: Record<string, ComponentType<{ arg?: string }>> = {
  rest: RestConsole, graphql: GraphqlConsole, paging: PagingTool,
  jwt: JwtTool, oauth: OauthTool, refresh: RefreshTool, policy: PolicyTool,
  transport: TransportTool, realtime: RealtimeTool, amqp: AmqpTool, protobuf: ProtobufTool, chooser: ChooserTool,
  limiter: LimiterTool, cors: CorsTool, sqli: SqliTool, csrf: CsrfTool, xss: XssTool, retry: RetryTool, budget: BudgetTool,
}
export const LABS = [
  { id: 'api', title: 'API console', about: 'Send REST and GraphQL requests to a working in-browser shop API.', tools: [['rest', 'REST'], ['graphql', 'GraphQL'], ['paging', 'Page drift']] },
  { id: 'auth', title: 'Auth lab', about: 'Inspect tokens, attack a login flow and compare access models.', tools: [['jwt', 'JWT inspector'], ['oauth', 'OAuth and PKCE'], ['refresh', 'Refresh rotation'], ['policy', 'RBAC, ABAC, ACL']] },
  { id: 'protocols', title: 'Protocol simulators', about: 'Lose packets, compare push with polling, route events, count bytes.', tools: [['transport', 'TCP, UDP, QUIC'], ['realtime', 'Polling and push'], ['amqp', 'AMQP routing'], ['protobuf', 'Protobuf size'], ['chooser', 'Which protocol?']] },
  { id: 'security', title: 'Security lab', about: 'Attack the shop, then switch on the defences one by one.', tools: [['limiter', 'Rate limiting'], ['cors', 'CORS'], ['sqli', 'SQL injection'], ['csrf', 'CSRF'], ['xss', 'XSS'], ['retry', 'Retry storm'], ['budget', 'Error budget']] },
]
