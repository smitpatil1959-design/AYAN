import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import config from '../vite.config'

test('an unreachable local Worker returns a JSON 503 instead of an empty 500', () => {
  const options = config.server!.proxy!['/api']
  assert.notEqual(typeof options, 'string')
  if (typeof options === 'string') return
  const proxy = new EventEmitter()
  options.configure!(proxy as never, options)
  let status = 0
  let headers: Record<string, string> = {}
  let body = ''
  const response = {
    headersSent: false,
    writableEnded: false,
    writeHead(code: number, values: Record<string, string>) {
      status = code
      headers = values
      this.headersSent = true
    },
    end(value: string) { body = value; this.writableEnded = true },
  }
  proxy.emit('error', new Error('ECONNREFUSED internal connection details'), {}, response)
  assert.equal(status, 503)
  assert.equal(headers['Content-Type'], 'application/json')
  assert.equal(headers['Cache-Control'], 'no-store')
  assert.equal(JSON.parse(body).error.code, 'API_UNAVAILABLE')
  assert.match(JSON.parse(body).error.message, /npm run dev/)
  assert.ok(!body.includes('internal connection details'))
  // A second transport failure must not write headers/body after the response ended.
  proxy.emit('error', new Error('retry'), {}, {
    headersSent: true,
    writableEnded: true,
    writeHead() { assert.fail('response was already sent') },
    end() { assert.fail('response was already sent') },
  })
})
