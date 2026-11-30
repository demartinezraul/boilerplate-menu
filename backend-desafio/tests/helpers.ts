import request from 'supertest'
import { expect } from 'vitest'
import app from '../src/app'
import { MenuNode } from '../src/services/menu'

const MENU_URL = '/api/v1/menu'

export function postMenu(body: unknown) {
  return request(app)
    .post(MENU_URL)
    .send(body as object)
}

export function deleteMenu(id: string) {
  return request(app).delete(`${MENU_URL}/${id}`)
}

export async function getMenuTree(): Promise<MenuNode[]> {
  const response = await request(app).get(MENU_URL)
  expect(response.status).toBe(200)
  return response.body
}

export async function createMenu(name: string, relatedId?: string): Promise<string> {
  const response = await postMenu({ name, relatedId })
  expect(response.status).toBe(201)
  return response.body.id
}

export function countNodes(tree: MenuNode[]): number {
  let count = 0
  const pending = [...tree]
  for (let node = pending.pop(); node; node = pending.pop()) {
    count++
    pending.push(...(node.submenus ?? []))
  }
  return count
}
