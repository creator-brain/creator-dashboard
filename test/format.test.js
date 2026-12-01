import test from 'node:test'
import assert from 'node:assert/strict'
import { guessFormat, isLive } from '../src/model.js'
import { toDeal, updateProperties } from '../server/notion.js'

const deal = fields => ({ brand: 'Brand', agency: '', type: [], platforms: [], format: '', ...fields })

test('Format decides the tab when it is set', () => {
  assert.equal(isLive(deal({ format: 'UGC video', type: ['Livestream'], platforms: ['Live'] })), false)
  assert.equal(isLive(deal({ format: 'Livestream', type: ['UGC'] })), true)
})

test('without Format, Deal Type wins over Platforms', () => {
  assert.equal(guessFormat(deal({ type: ['Gifted', 'UGC'], platforms: ['TikTok', 'Live'] })), 'UGC video')
  assert.equal(guessFormat(deal({ type: ['Livestream'] })), 'Livestream')
  assert.equal(guessFormat(deal({ platforms: ['Live'] })), 'Livestream')
  assert.equal(guessFormat(deal({ brand: 'Bioderma (TikTok Shop LIVE)' })), 'Livestream')
  assert.equal(guessFormat(deal({})), 'UGC video')
})

test('Format is read from and written to the Notion select', () => {
  const page = { id: 'p', properties: { Format: { type: 'select', select: { name: 'Livestream' } } } }
  assert.equal(toDeal(page).format, 'Livestream')
  assert.deepEqual(updateProperties({ prop: 'format', value: 'UGC video' }), { Format: { select: { name: 'UGC video' } } })
  assert.deepEqual(updateProperties({ prop: 'format', value: null }), { Format: { select: null } })
})
