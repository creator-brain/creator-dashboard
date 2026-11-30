import test from 'node:test'
import assert from 'node:assert/strict'
import { searchDeals, sourcesOf } from '../src/model.js'

const deals = [
  { id: '1', brand: 'Acme Studio', agency: '', product: '', next: '', fee: '', status: 'Awaiting brand', gmail: 'gmail-thread', instagramLinked: true, type: ['UGC'], platforms: [] },
  { id: '2', brand: 'Acme', agency: '', product: '', next: '', fee: '', status: 'Completed', gmail: 'gmail-thread', type: ['UGC'], platforms: [] },
  { id: '3', brand: 'Live Co', agency: 'Acme Agency', product: '', next: '', fee: '', status: 'Action needed', instagramLinked: true, type: ['Livestream'], platforms: ['Live'] },
]

test('search returns one direct match as one result', () => {
  assert.deepEqual(searchDeals(deals, 'live co').map(deal => deal.id), ['3'])
})

test('search includes both tabs and archive, ranking brand matches first', () => {
  assert.deepEqual(searchDeals(deals, ' ACME ').map(deal => deal.id), ['2', '1', '3'])
})

test('search returns zero results for no match', () => {
  assert.deepEqual(searchDeals(deals, 'missing'), [])
  assert.deepEqual(searchDeals(deals, '   '), [])
})

test('saved conversations determine the source pills and are both searchable', () => {
  assert.deepEqual(sourcesOf(deals[0]), ['Email', 'Instagram'])
  assert.deepEqual(sourcesOf({ gmail: 'gmail-thread', agency: 'Instagram' }), ['Email'])
  assert.deepEqual(sourcesOf({ agency: 'Instagram → WhatsApp' }), ['WhatsApp'])
  assert.deepEqual(sourcesOf({ agency: 'Instagram' }), ['Instagram'])
  assert.deepEqual(sourcesOf({ agency: 'Agency' }), ['Unknown'])
  assert.ok(searchDeals(deals, 'email').some(deal => deal.id === '1'))
  assert.ok(searchDeals(deals, 'instagram').some(deal => deal.id === '1'))
})
