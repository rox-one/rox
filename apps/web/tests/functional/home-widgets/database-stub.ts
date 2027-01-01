import type { Route } from '@playwright/test';
import type { ColumnDetail } from '../../../src/lib/service-clients/service-storage/generated/schemas/columnDetail';
import type { DatabaseDetail } from '../../../src/lib/service-clients/service-storage/generated/schemas/databaseDetail';
import type { DataType } from '../../../src/lib/service-clients/service-storage/generated/schemas/dataType';
import type { ListedDatabase } from '../../../src/lib/service-clients/service-storage/generated/schemas/listedDatabase';
import type { SavedQuery } from '../../../src/lib/service-clients/service-storage/generated/schemas/savedQuery';
import type { SaveQueryRequest } from '../../../src/lib/service-clients/service-storage/generated/schemas/saveQueryRequest';
import type {
  DatabaseRowFieldsFragment,
  SoupPropertyValueFieldsFragment,
} from '../../../src/lib/service-clients/service-storage/graphql/generated/graphql';

const EPOCH = '2026-01-01T00:00:00Z';
const id = (tail: number) =>
  `01a2f000-0000-7000-8000-${String(tail).padStart(12, '0')}`;

const DATABASE = id(900);
const TABLE = id(901);
const PAID = id(910);
const AMOUNT = id(911);
const SOURCE = id(912);

/** Where an order came from, by option id. */
const SOURCES: Record<string, string> = {
  [id(920)]: 'Сайт',
  [id(921)]: 'Почта',
  [id(922)]: 'Знакомые',
};

export type StubOrder = {
  /** When it was paid, an instant. */
  paid: string;
  amount: number;
  source?: 'Сайт' | 'Почта' | 'Знакомые';
};

const column = (
  definitionId: string,
  name: string,
  type: DataType,
  options: Record<string, string> = {}
): ColumnDetail => ({
  column: {
    id: `${definitionId.slice(0, -3)}8${definitionId.slice(-2)}`,
    table_id: TABLE,
    property_definition_id: definitionId,
    display_name: name,
    config: null,
    infer_type: false,
    position: definitionId.slice(-3),
  },
  definition: {
    definition: {
      id: definitionId,
      display_name: name,
      data_type: type,
      is_metadata: false,
      is_multi_select: false,
      is_system: false,
      owner: { scope: 'database', database_id: DATABASE },
      specific_entity_type: null,
      created_at: EPOCH,
      updated_at: EPOCH,
    },
    property_options: Object.entries(options).map(
      ([optionId, value], index) => ({
        id: optionId,
        property_definition_id: definitionId,
        value: { type: 'string', value },
        display_order: index,
        color: null,
        created_at: EPOCH,
        updated_at: EPOCH,
      })
    ),
  },
  shared_outside_database: false,
  sql_name: `"${name}"`,
  writable: true,
});

/** A database of paid orders: when, how much and where from. */
const detail = (viewer: string): DatabaseDetail => ({
  database: {
    id: DATABASE,
    name: 'Продажи',
    owner_id: viewer,
    project_id: null,
    created_at: EPOCH,
    trashed_at: null,
  },
  grant: 'owner',
  tables: [
    {
      table: {
        id: TABLE,
        database_id: DATABASE,
        name: 'Заказы',
        position: '80',
        version: 1,
      },
      sql_name: '"Продажи"."Заказы"',
      columns: [
        column(PAID, 'Оплачен', 'DATE'),
        column(AMOUNT, 'Выручка', 'NUMBER'),
        column(SOURCE, 'Откуда', 'SELECT_STRING', SOURCES),
      ],
      views: [],
    },
  ],
});

const sourceId = (name: string) =>
  Object.keys(SOURCES).find((option) => SOURCES[option] === name)!;

function row(
  viewer: string,
  order: StubOrder,
  index: number
): DatabaseRowFieldsFragment {
  const property = (
    propertyDefinitionId: string,
    value: SoupPropertyValueFieldsFragment
  ) => ({
    id: `${propertyDefinitionId}-${index}`,
    propertyDefinitionId,
    value,
  });
  return {
    __typename: 'GraphqlSoupDatabaseRow',
    id: id(1000 + index),
    tableId: TABLE,
    position: `${(129 + (index % 64)).toString(16)}80`,
    ownerId: viewer,
    createdAt: EPOCH,
    updatedAt: EPOCH,
    cacheProjection: null,
    notifications: [],
    properties: [
      property(PAID, {
        __typename: 'GraphqlDatePropertyValue',
        dateValue: order.paid,
        dateHasTime: false,
      }),
      property(AMOUNT, {
        __typename: 'GraphqlNumberPropertyValue',
        numberValue: order.amount,
      }),
      ...(order.source
        ? [
            property(SOURCE, {
              __typename: 'GraphqlSelectOptionPropertyValue',
              optionIds: [sourceId(order.source)],
              selectedOptions: null,
            }),
          ]
        : []),
    ],
  };
}

/** Counts the orders per source, as the server groups a table's rows. */
function bins(orders: StubOrder[]) {
  const counts = new Map<string, number>();
  for (const { source } of orders) {
    const key = source ? sourceId(source) : '';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, totalCount]) => ({
    __typename: 'GraphqlSoupBin',
    key,
    totalCount,
    items: [],
    nextCursor: null,
  }));
}

/**
 * Answers what the person's databases are read with: the list, the schema, the
 * saved questions and the rows. Says whether the request was one of them.
 */
export async function answerDatabases(
  route: Route,
  input: { viewer: string; orders: StubOrder[]; saved: SavedQuery[] }
): Promise<boolean> {
  const { viewer, orders, saved } = input;
  const request = route.request();
  const { pathname } = new URL(request.url());
  const database = detail(viewer);
  if (pathname === '/dss/databases') {
    const listed: ListedDatabase = {
      ...database,
      tables: database.tables.map(({ table }) => table),
    };
    await route.fulfill({ json: [listed] });
    return true;
  }
  if (pathname === `/dss/databases/${DATABASE}`) {
    await route.fulfill({ json: database });
    return true;
  }
  if (pathname === '/dss/databases/queries' && request.method() === 'POST') {
    const asked: SaveQueryRequest = request.postDataJSON();
    const query: SavedQuery = {
      id: id(950 + saved.length),
      createdAt: EPOCH,
      createdBy: viewer,
      databaseId: asked.databaseId ?? null,
      definition: asked.definition,
    };
    saved.push(query);
    await route.fulfill({ json: query });
    return true;
  }
  const queryId = /^\/dss\/databases\/queries\/([^/]+)$/.exec(pathname)?.[1];
  if (queryId) {
    const query = saved.find((entry) => entry.id === queryId);
    await route.fulfill(
      query ? { json: query } : { status: 404, json: { message: 'no' } }
    );
    return true;
  }
  if (pathname !== '/dss/items/soup/graphql') return false;
  const { operationName }: { operationName: string } = request.postDataJSON();
  if (operationName === 'DatabaseRows') {
    const items = orders.map((order, index) => row(viewer, order, index));
    await route.fulfill({
      json: {
        data: { user: { id: viewer, soup: { items, nextCursor: null } } },
      },
    });
    return true;
  }
  if (operationName === 'GroupSoup') {
    await route.fulfill({
      json: {
        data: { user: { id: viewer, groupSoup: { bins: bins(orders) } } },
      },
    });
    return true;
  }
  return false;
}
