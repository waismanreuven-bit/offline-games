'use strict'
// Offline Games: static page + authoritative matchmaking server. No dependencies.
const http = require('http')
const fs = require('fs')
const path = require('path')
const { getWinner, createBoard, getLegalMoves, applyMove, isInCheck, hasLegalMove, otherColor } = require('./rules.js')

const PORT = +process.env.PORT || 3000
const COLORS = ['white', 'black']
const QUEUES = ['three', 'four', 'chess']
const WAIT_LIFE = 20_000
const MATCH_IDLE = 30 * 60_000
const RESULT_LIFE = 10 * 60_000

const queues = Object.fromEntries(QUEUES.map(q => [q, null])) // one waiting ticket each
const matches = new Map() // id -> match
const byPid = new Map() // pid -> match id

function startingPos(k) {
  return k === 'chess' ? { kind: 'chess', board: createBoard(), lastMove: null, captured: [] }
    : { kind: k, board: Array(k === 'three' ? 9 : 16).fill(null), line: [] }
}

function advance(position, seat, to, from) {
  if (!Number.isInteger(to) || to < 0 || to >= position.board.length) return null
  if (position.kind === 'chess') {
    if (!Number.isInteger(from) || position.board[from]?.color !== COLORS[seat]) return null
    const move = getLegalMoves(position.board, from, position.lastMove).find(m => m.to === to)
    if (!move) return null
    const cap = position.board[move.enPassant ?? to], board = applyMove(position.board, move), turn = otherColor(COLORS[seat])
    return {
      position: { kind: 'chess', board, lastMove: move, captured: cap ? [...position.captured, cap] : position.captured },
      outcome: hasLegalMove(board, turn, move) ? null : isInCheck(board, turn) ? { winner: seat, reason: 'checkmate' } : { winner: null, reason: 'draw' },
    }
  }
  if (position.board[to] !== null) return null
  const board = [...position.board]; board[to] = seat === 0 ? 'X' : 'O'
  const win = getWinner(board, position.kind === 'three' ? 3 : 4)
  return {
    position: { ...position, board, line: win?.line ?? [] },
    outcome: win ? { winner: seat, reason: 'line' } : board.every(Boolean) ? { winner: null, reason: 'draw' } : null,
  }
}

const rand = () => require('crypto').randomBytes(12).toString('hex')
const okPid = p => typeof p === 'string' && /^[A-Za-z0-9_-]{8,48}$/.test(p)
const kindOf = k => (k === 'account' ? 'account' : 'guest')

function sweep(now) {
  for (const q of QUEUES) if (queues[q] && now - queues[q].ts > WAIT_LIFE) queues[q] = null
  for (const [id, m] of matches) {
    const limit = m.outcome ? RESULT_LIFE : MATCH_IDLE
    if (now - m.updated > limit) {
      matches.delete(id)
      for (const p of m.players) if (byPid.get(p) === id) byPid.delete(p)
    }
  }
}

function current(pid, queue) {
  const id = byPid.get(pid)
  const m = id && matches.get(id)
  return m && m.queue === queue ? m : null
}

function viewOf(pid, queue) {
  const m = current(pid, queue)
  if (m) return { phase: 'match', id: m.id, data: { queue: m.queue, players: m.players, kinds: m.kinds, ply: m.ply, position: m.position, outcome: m.outcome, created: m.created, updated: m.updated } }
  if (queues[queue]?.pid === pid) return { phase: 'waiting' }
  return { phase: 'idle' }
}

const buckets = new Map()
function limited(ip, now) {
  const b = buckets.get(ip) || { t: now, n: 0 }
  if (now - b.t > 10_000) { b.t = now; b.n = 0 }
  b.n++; buckets.set(ip, b)
  return b.n > 60
}

function handle(body, now) {
  const { action, queue, pid } = body
  if (!okPid(pid) || !QUEUES.includes(queue)) return [400, { error: 'Bad request.' }]
  sweep(now)
  const mine = current(pid, queue)
  switch (action) {
    case 'state': {
      const w = queues[queue]
      if (w && w.pid === pid) w.ts = now // polling doubles as the waiting heartbeat
      return [200, viewOf(pid, queue)]
    }
    case 'join': {
      if (mine && !mine.outcome) return [200, viewOf(pid, queue)]
      if (mine) byPid.delete(pid) // finished match: start fresh
      const kind = kindOf(body.kind), w = queues[queue]
      if (w && w.pid !== pid && now - w.ts < WAIT_LIFE) {
        const first = Math.random() < 0.5, id = rand()
        const m = {
          id, queue, players: first ? [pid, w.pid] : [w.pid, pid], kinds: first ? [kind, w.kind] : [w.kind, kind],
          ply: 0, position: startingPos(queue), outcome: null, created: now, updated: now,
        }
        matches.set(id, m); byPid.set(pid, id); byPid.set(w.pid, id); queues[queue] = null
      } else if (!w || w.pid === pid || now - w.ts >= WAIT_LIFE) {
        queues[queue] = { pid, kind, ts: now }
      }
      return [200, viewOf(pid, queue)]
    }
    case 'dismiss': {
      if (mine && mine.outcome) byPid.delete(pid)
      return [200, viewOf(pid, queue)]
    }
    case 'cancel': {
      if (queues[queue]?.pid === pid) queues[queue] = null
      return [200, viewOf(pid, queue)]
    }
    case 'move': {
      const m = mine
      if (!m || m.id !== body.id || m.outcome) return [409, { error: 'The board changed. Check the latest position and try again.', ...viewOf(pid, queue) }]
      const seat = m.players.indexOf(pid)
      if (m.ply !== body.ply || m.ply % 2 !== seat) return [409, { error: 'Not your turn.', ...viewOf(pid, queue) }]
      const to = body.to, from = body.from
      const next = advance(m.position, seat, to, from)
      if (!next) return [409, { error: 'That move is not legal.', ...viewOf(pid, queue) }]
      m.position = next.position; m.outcome = next.outcome; m.ply++; m.updated = now
      return [200, viewOf(pid, queue)]
    }
    case 'leave': {
      if (queues[queue]?.pid === pid) queues[queue] = null
      if (mine && !mine.outcome) {
        mine.outcome = { winner: 1 - mine.players.indexOf(pid), reason: 'left' }; mine.updated = now
      }
      return [200, viewOf(pid, queue)]
    }
  }
  return [400, { error: 'Unknown action.' }]
}

const PUBLIC = path.join(__dirname, 'public')
const html = () => fs.readFileSync(path.join(PUBLIC, 'index.html'))

const server = http.createServer((req, res) => {
  const now = Date.now()
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(obj))
  }
  if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?') || req.url === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
    return res.end(html())
  }
  if (req.method === 'GET' && req.url === '/api/ping') return send(200, { ok: true, matches: matches.size })
  if (req.method === 'GET' && req.url === '/healthz') return send(200, { ok: true })
  if (req.method === 'POST' && req.url === '/api/online') {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim()
    if (limited(ip, now)) return send(429, { error: 'Too many requests.' })
    let size = 0; const chunks = []
    req.on('data', c => { size += c.length; if (size > 4096) req.destroy(); else chunks.push(c) })
    req.on('end', () => {
      let body
      try { body = JSON.parse(Buffer.concat(chunks).toString()) } catch { return send(400, { error: 'Bad request.' }) }
      if (!body || typeof body !== 'object') return send(400, { error: 'Bad request.' })
      const [code, out] = handle(body, now)
      send(code, out)
    })
    return
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found')
})

setInterval(() => { const n = Date.now(); sweep(n); for (const [k, b] of buckets) if (n - b.t > 60_000) buckets.delete(k) }, 30_000).unref()
if (require.main === module) server.listen(PORT, () => console.log('Offline Games on :' + PORT))
module.exports = { server, handle }
