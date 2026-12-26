import { randomUUID } from "node:crypto";
import {
  test,
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

// Acceptance tests derived solely from the public API/UI contracts, before implementation.
const origin = "http://localhost:8000";
const api = "/api/v1";
const filterName = "Только мои мероприятия";
const walk = {
  title: "Прогулка по улице Баумана",
  event_date: "2027-06-01",
  event_time: "10:00",
  description: "Главная пешеходная улица Казани",
  location: "ул. Баумана",
};
const museum = {
  title: "Музей естественной истории Татарстана",
  event_date: "2027-06-02",
  event_time: "14:00",
  description: "Зал сибирского мамонта",
  location: "Казанский Кремль",
};
type EventRecord = typeof walk & {
  id: string;
  trip_id: string;
  owner_id: string;
};
type Actor = { context: BrowserContext; id: string };

async function actor(browser: Browser, name: string): Promise<Actor> {
  const context = await browser.newContext({ baseURL: origin });
  const response = await context.request.post(`${api}/auth/register`, {
    headers: { Origin: origin },
    data: {
      email: `${name}-${randomUUID()}@example.com`,
      password: "Example9!",
    },
  });
  expect(response.status(), "synthetic account registration").toBe(201);
  return { context, id: (await response.json()).user.id };
}

async function createEvent(
  user: Actor,
  tripId: string,
  data = walk,
): Promise<EventRecord> {
  const response = await user.context.request.post(
    `${api}/trips/${tripId}/events`,
    {
      headers: { Origin: origin },
      data,
    },
  );
  expect(response.status(), "real API event fixture").toBe(201);
  return (await response.json()).event;
}

async function fixture(browser: Browser) {
  const organizer = await actor(browser, "anna");
  const participant = await actor(browser, "boris");
  const response = await organizer.context.request.post(`${api}/trips`, {
    headers: { Origin: origin },
    data: {
      title: "Казань",
      start_date: "2027-06-01",
      end_date: "2027-06-05",
      destination: "Казань",
    },
  });
  expect(response.status()).toBe(201);
  const tripId: string = (await response.json()).trip.id;
  const invitation = await organizer.context.request.post(
    `${api}/trips/${tripId}/invitations`,
    {
      headers: { Origin: origin },
    },
  );
  expect(invitation.status()).toBe(201);
  const token = new URL((await invitation.json()).url).pathname
    .split("/")
    .pop();
  const joined = await participant.context.request.post(
    `${api}/invitations/${token}/join`,
    {
      headers: { Origin: origin },
    },
  );
  expect(joined.status()).toBe(200);
  return {
    organizer,
    participant,
    tripId,
    async close() {
      // The runner may already have closed contexts after a test timeout.
      await organizer.context.close().catch(() => {});
      await participant.context.close().catch(() => {});
    },
  };
}

async function openTrip(user: Actor): Promise<Page> {
  const page = await user.context.newPage();
  await page.goto(origin);
  // Navigate through the public UI; the client route is deliberately not assumed.
  await page.getByText("Казань", { exact: true }).first().click();
  await expect(
    page.getByRole("button", { name: "Добавить мероприятие", exact: true }),
  ).toBeVisible();
  return page;
}

const filter = (page: Page) =>
  page.getByRole("checkbox", { name: filterName, exact: true });
const cards = (page: Page) => page.getByRole("article");
const card = (page: Page, title: string) =>
  cards(page).filter({
    has: page.getByRole("heading", { name: title, exact: true }),
  });
async function titles(page: Page, expected: string[]) {
  await expect(cards(page).getByRole("heading")).toHaveText(expected);
}
async function ownershipOrder(page: Page, expected: boolean[]) {
  expect(
    await Promise.all(
      (await cards(page).all()).map(
        async (item) =>
          (await item.getByText("Изменить", { exact: true }).count()) > 0,
      ),
    ),
    "ownership disambiguates equal-title events in API order",
  ).toEqual(expected);
}
async function events(user: Actor, tripId: string): Promise<EventRecord[]> {
  const response = await user.context.request.get(
    `${api}/trips/${tripId}/events`,
  );
  expect(response.status()).toBe(200);
  return (await response.json()).items;
}
async function fillEvent(page: Page, data = walk) {
  await page.getByLabel("Название", { exact: true }).fill(data.title);
  await page.getByLabel("Дата", { exact: true }).fill(data.event_date);
  await page.getByLabel("Время", { exact: true }).fill(data.event_time);
  await page.getByLabel("Описание", { exact: true }).fill(data.description);
  await page
    .getByLabel("Локация (необязательно)", { exact: true })
    .fill(data.location);
}

for (const role of ["organizer", "participant"] as const) {
  test(`L12-F1/F2/F3: ${role} — all → own → all preserves API order and data without requests`, async ({
    browser,
  }) => {
    const f = await fixture(browser);
    try {
      const current = f[role];
      const other = f[role === "organizer" ? "participant" : "organizer"];
      // Intentionally insert out of chronological order; both roles own a subset.
      await createEvent(current, f.tripId, museum);
      await createEvent(other, f.tripId, walk);
      await createEvent(current, f.tripId, walk);
      const before = await events(current, f.tripId);
      expect(before.map((event) => event.title)).toEqual([
        walk.title,
        walk.title,
        museum.title,
      ]);
      const page = await openTrip(current);
      await expect(filter(page)).not.toBeChecked();
      await titles(
        page,
        before.map((event) => event.title),
      );
      await ownershipOrder(
        page,
        before.map((event) => event.owner_id === current.id),
      );
      const requests: string[] = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith(api))
          requests.push(request.method() + " " + request.url());
      });
      await filter(page).check();
      await titles(
        page,
        before
          .filter((event) => event.owner_id === current.id)
          .map((event) => event.title),
      );
      await page.waitForTimeout(150);
      await filter(page).uncheck();
      await titles(
        page,
        before.map((event) => event.title),
      );
      await ownershipOrder(
        page,
        before.map((event) => event.owner_id === current.id),
      );
      // Also allow asynchronous effects after each rendered state to run.
      await page.waitForTimeout(150);
      expect(requests, "switching is a local presentation operation").toEqual(
        [],
      );
      expect(
        await events(current, f.tripId),
        "filtering must not mutate persisted events",
      ).toEqual(before);
    } finally {
      await f.close();
    }
  });
}

test("L12-F4: no own events and completely empty route have distinct recoverable states", async ({
  browser,
}) => {
  const f = await fixture(browser);
  try {
    const foreign = await createEvent(f.organizer, f.tripId);
    const page = await openTrip(f.participant);
    await expect(filter(page)).toBeVisible();
    await filter(page).check();
    await expect(
      page.getByText("У вас пока нет мероприятий в этой поездке", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await filter(page).uncheck();
    await titles(page, [walk.title]);
    const removed = await f.organizer.context.request.delete(
      `${api}/trips/${f.tripId}/events/${foreign.id}`,
      { headers: { Origin: origin } },
    );
    expect(removed.status()).toBe(204);
    await page.reload();
    await expect(filter(page)).not.toBeChecked();
    await expect(
      page.getByText("В маршруте пока пусто — добавьте первое мероприятие", {
        exact: true,
      }),
    ).toBeVisible();
    await filter(page).check();
    await expect(
      page.getByText("У вас пока нет мероприятий в этой поездке", {
        exact: true,
      }),
    ).toBeVisible();
    await filter(page).uncheck();
    await expect(
      page.getByText("В маршруте пока пусто — добавьте первое мероприятие", {
        exact: true,
      }),
    ).toBeVisible();
  } finally {
    await f.close();
  }
});

test("L12-F5/F6: add, edit and delete own events preserve filter; leaving the trip resets it", async ({
  browser,
}) => {
  const f = await fixture(browser);
  try {
    await createEvent(f.organizer, f.tripId, museum);
    const page = await openTrip(f.participant);
    await expect(filter(page)).toBeVisible();
    await filter(page).check();
    await page
      .getByRole("button", { name: "Добавить мероприятие", exact: true })
      .click();
    await fillEvent(page);
    await page.getByRole("button", { name: "Добавить", exact: true }).click();
    await expect(filter(page)).toBeChecked();
    await titles(page, [walk.title]);
    await card(page, walk.title).getByText("Изменить", { exact: true }).click();
    await fillEvent(page, museum);
    await page.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(filter(page)).toBeChecked();
    await titles(page, [museum.title]);
    await card(page, museum.title)
      .getByText("Удалить", { exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Удалить мероприятие?", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Удалить", exact: true })
      .click();
    await expect(filter(page)).toBeChecked();
    await expect(cards(page)).toHaveCount(0);
    await expect(
      page.getByText("У вас пока нет мероприятий в этой поездке", {
        exact: true,
      }),
    ).toBeVisible();
    expect(
      (await events(f.participant, f.tripId)).map((event) => event.owner_id),
    ).toEqual([f.organizer.id]);
    await page.getByText("К списку поездок", { exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Мои поездки", exact: true }),
    ).toBeVisible();
    await page.getByText("Казань", { exact: true }).first().click();
    await expect(filter(page)).not.toBeChecked();
    await titles(page, [museum.title]);
  } finally {
    await f.close();
  }
});

test("L12-F6: neither participant nor organizer can manage foreign events; outsider cannot read or write", async ({
  browser,
}) => {
  const f = await fixture(browser);
  const outsider = await actor(browser, "outsider");
  try {
    const organizerEvent = await createEvent(f.organizer, f.tripId, walk);
    const participantEvent = await createEvent(f.participant, f.tripId, museum);
    for (const [current, foreign] of [
      [f.organizer, participantEvent],
      [f.participant, organizerEvent],
    ] as const) {
      const page = await openTrip(current);
      await expect(
        card(page, foreign.title).getByText("Изменить", { exact: true }),
      ).toHaveCount(0);
      await expect(
        card(page, foreign.title).getByText("Удалить", { exact: true }),
      ).toHaveCount(0);
      await expect(filter(page)).toBeVisible();
      await filter(page).check();
      await expect(card(page, foreign.title)).toHaveCount(0);
      const url = `${api}/trips/${f.tripId}/events/${foreign.id}`;
      expect(
        (
          await current.context.request.patch(url, {
            headers: { Origin: origin },
            data: {
              title: foreign.title === walk.title ? museum.title : walk.title,
            },
          })
        ).status(),
      ).toBe(403);
      expect(
        (
          await current.context.request.delete(url, {
            headers: { Origin: origin },
          })
        ).status(),
      ).toBe(403);
    }
    const baseline = await events(f.organizer, f.tripId);
    const url = `${api}/trips/${f.tripId}`;
    for (const path of [url, `${url}/events`, `${url}/members`]) {
      expect((await outsider.context.request.get(path)).status()).toBe(403);
    }
    expect(
      (
        await outsider.context.request.post(`${url}/events`, {
          headers: { Origin: origin },
          data: walk,
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await outsider.context.request.patch(
          `${url}/events/${organizerEvent.id}`,
          { headers: { Origin: origin }, data: { title: museum.title } },
        )
      ).status(),
    ).toBe(403);
    expect(
      (
        await outsider.context.request.delete(
          `${url}/events/${organizerEvent.id}`,
          { headers: { Origin: origin } },
        )
      ).status(),
    ).toBe(403);
    expect(await events(f.organizer, f.tripId)).toEqual(baseline);
    expect(baseline).toEqual(
      expect.arrayContaining([organizerEvent, participantEvent]),
    );
  } finally {
    await outsider.context.close().catch(() => {});
    await f.close();
  }
});

test("L12-F1/F2 accessibility: keyboard, visible focus, 44px target and 360px viewport", async ({
  browser,
}) => {
  const f = await fixture(browser);
  try {
    await createEvent(f.organizer, f.tripId);
    const page = await openTrip(f.participant);
    await page.setViewportSize({ width: 360, height: 800 });
    const control = filter(page);
    await expect(control).toBeVisible();
    await expect(control).not.toBeChecked();
    const target = await control.evaluate((input) => {
      const element = input as HTMLInputElement;
      const regions = [element, ...Array.from(element.labels ?? [])].map(
        (node) => {
          const box = node.getBoundingClientRect();
          return {
            width: box.width,
            height: box.height,
            left: box.left,
            right: box.right,
          };
        },
      );
      return regions.find((box) => box.width >= 44 && box.height >= 44);
    });
    expect(
      target,
      "checkbox or associated clickable label provides a 44×44 target",
    ).toBeTruthy();
    expect(target!.left).toBeGreaterThanOrEqual(0);
    expect(target!.right).toBeLessThanOrEqual(360);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    await page.mouse.click(0, 0);
    for (
      let index = 0;
      index < 60 &&
      !(await control.evaluate((node) => node === document.activeElement));
      index++
    ) {
      await page.keyboard.press("Tab");
    }
    await expect(control).toBeFocused();
    expect(
      await control.evaluate((node) => {
        const candidates: Element[] = [
          node,
          ...Array.from((node as HTMLInputElement).labels ?? []),
        ];
        for (
          let parent = node.parentElement, depth = 0;
          parent && depth < 3;
          parent = parent.parentElement, depth++
        )
          candidates.push(parent);
        return candidates.some((element) => {
          const style = getComputedStyle(element);
          return (
            (style.outlineStyle !== "none" &&
              parseFloat(style.outlineWidth) > 0) ||
            style.boxShadow !== "none"
          );
        });
      }),
      "keyboard focus has a visible outline or shadow",
    ).toBe(true);
    await page.keyboard.press("Space");
    await expect(control).toBeChecked();
    await expect(
      page.getByText("У вас пока нет мероприятий в этой поездке", {
        exact: true,
      }),
    ).toBeVisible();
    await page.keyboard.press("Space");
    await expect(control).not.toBeChecked();
    await titles(page, [walk.title]);
  } finally {
    await f.close();
  }
});
