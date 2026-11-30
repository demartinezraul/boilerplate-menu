import { MenuNode } from '../../src/services/menu'

export const pdfMenuTree: MenuNode[] = [
  {
    id: '1',
    name: 'Eletrodomésticos',
    submenus: [
      {
        id: '2',
        name: 'Televisores',
        submenus: [
          {
            id: '3',
            name: 'LCD',
            submenus: [
              { id: '4', name: '110' },
              { id: '5', name: '220' },
            ],
          },
          { id: '6', name: 'Plasma' },
        ],
      },
    ],
  },
  {
    id: '7',
    name: 'Informática',
    submenus: [
      {
        id: '8',
        name: 'Computadores',
        submenus: [
          {
            id: '9',
            name: 'Apple',
            submenus: [
              { id: '10', name: 'MacBook', submenus: [{ id: '11', name: 'Cabos' }] },
              { id: '12', name: 'iMac' },
            ],
          },
        ],
      },
    ],
  },
]
