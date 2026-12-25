import { DATA_SOURCE_ID, notion } from './notion.js'
import { normalizeWorksheet } from '../src/brandWorksheet.js'

const WORKSHEET_PROPERTY = 'Worksheet Responses'

const FIELD_NAMES = {
  identity: 'Brand Identity',
  northStar: 'Content North Star',
  audience: 'Audience',
  voice: 'Voice and Style',
}
const asText = parts => (parts || []).map(part => part.plain_text ?? part.text?.content ?? '').join('')

function richText(value) {
  // Notion caps each text object at 2,000 characters. Keep surrogate pairs intact.
  const parts = []
  let part = ''
  for (const character of value) {
    if (part.length + character.length > 2000) {
      parts.push({ type: 'text', text: { content: part } })
      part = ''
    }
    part += character
  }
  if (part) parts.push({ type: 'text', text: { content: part } })
  return parts
}

function readWorksheet(page) {
  const value = asText(page.properties[WORKSHEET_PROPERTY]?.rich_text)
  if (!value) return {}
  try {
    return normalizeWorksheet(JSON.parse(value))
  } catch {
    return {}
  }
}

function readProfile(page) {
  const properties = page.properties
  return {
    id: asText(properties['Studio ID']?.rich_text) || page.id,
    name: asText(properties.Name?.title),
    ...Object.fromEntries(Object.entries(FIELD_NAMES).map(([field, name]) =>
      [field, asText(properties[name]?.rich_text)])),
    worksheet: readWorksheet(page),
    storage: 'notion',
  }
}

function writeProperties(profile, existing) {
  const properties = {
    Name: { title: richText(profile.name) },
    'Studio ID': { rich_text: richText(profile.id) },
    ...Object.fromEntries(Object.entries(FIELD_NAMES).map(([field, name]) =>
      [name, { rich_text: richText(profile[field]) }])),
  }
  if (profile.worksheet) {
    const hasAnswers = Object.keys(profile.worksheet).length > 0
    if (hasAnswers || existing?.properties[WORKSHEET_PROPERTY]) {
      properties[WORKSHEET_PROPERTY] = {
        rich_text: hasAnswers ? richText(JSON.stringify(profile.worksheet, null, 2)) : [],
      }
    }
  }
  return properties
}

export function createNotionProfileStore(dataSourceId = process.env.NOTION_STUDIO_PROFILES_DATA_SOURCE_ID, request = notion) {
  if (!dataSourceId) return null
  const id = dataSourceId.trim().replace(/-/g, '').toLowerCase()
  const activeDealId = DATA_SOURCE_ID.replace(/-/g, '')
  const path = `/data_sources/${id}/query`
  const json = (method, body) => ({ method, body: JSON.stringify(body) })
  async function send(...args) {
    if (!/^[0-9a-f]{32}$/.test(id) || id === activeDealId) {
      throw Object.assign(new Error('Set NOTION_STUDIO_PROFILES_DATA_SOURCE_ID to the separate Brand Profiles data source ID.'), { status: 503 })
    }
    try {
      return await request(...args)
    } catch (error) {
      if ([403, 404].includes(error.status)) {
        throw Object.assign(new Error('Connect the dashboard’s Notion integration to the Scripting Studio Brand Profiles page, then refresh.'), { status: 503 })
      }
      throw error
    }
  }

  async function rows() {
    const pages = []
    let cursor
    do {
      const result = await send(path, json('POST', { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }))
      pages.push(...result.results.filter(page => page.object === 'page' && !page.archived && !page.in_trash))
      cursor = result.has_more ? result.next_cursor : null
    } while (cursor)
    return pages
  }

  let pending = Promise.resolve()
  function save(profile) {
    const task = pending.catch(() => {}).then(async () => {
      const sameId = (await rows()).find(page => (asText(page.properties['Studio ID']?.rich_text) || page.id) === profile.id)
      const properties = writeProperties(profile, sameId)
      const page = sameId
        ? await send(`/pages/${sameId.id}`, json('PATCH', { properties }))
        : await send('/pages', json('POST', { parent: { type: 'data_source_id', data_source_id: id }, properties }))
      return readProfile(page)
    })
    pending = task
    return task
  }

  return {
    list: async () => (await rows()).map(readProfile),
    save,
  }
}
