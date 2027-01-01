# Bots' computers

Personal bots get a Linux desktop from [E2B](https://e2b.dev/docs). Document
storage turns the computers on and off and hands out links to their screens; how
it works is in [personal bots](../architecture/personal-bots.md#its-computer).

## Settings

Both are document storage's (Doppler; locally
`~/.config/macro/rox-local-secrets.env`).

| Setting | What it does |
| --- | --- |
| `BOT_COMPUTER_E2B_API_KEY` | A secret: an API key of an E2B team that has nothing else in it. |
| `BOT_COMPUTER_PRICE_PER_HOUR_MICROS` | What an hour takes from the owner's daily limit for bots, in micro-dollars. Default 133200 ($0.1332). |

The default price is E2B's for 2 vCPUs and 2 GiB, read on 2027-01-01 on its
[pricing page](https://e2b.dev/pricing). A change applies to computers turned on
after it. The plan's own limits hold too: on the free one a computer is on for
an hour at most and ten are on at once. A bot says `computer_busy` past that.

## Turning it on

1. Run the migrations, then deploy document storage and the agent harness, then
   the web app.
2. Set a spending limit for the team in E2B's billing. Rox's daily limit is per
   owner; this one is for all of them together.
3. Set the key and restart document storage. Without one it starts without
   computers and logs `bots have no computers`.
4. As the owner of a personal bot, ask the bot to turn its computer on and write
   a file there. Its screen appears beside the chat. Take control, type, hand
   back, and check that a screen left open in another window stops working.
   Then press **Stop** and check that E2B lists no running sandbox.

The first time, also check what can only be seen at E2B: that
`curl https://example.com` fails on the computer, and that it has 2 vCPUs and
2 GiB, which is what the price is for.

## Turning it off

Close what is on first, then remove the key and restart document storage.
Without the key nothing charges or closes a computer: E2B ends it within 58
minutes, its time is not recorded, and what was set aside for it stays off its
owner's limit until the key is back.

Computers that are on or not paid for yet:

```sql
SELECT id, bot_id, host_id, opened_at, reserved_micros, charged_micros, taken_at, closed_at
FROM bot_computer_sessions WHERE finished_at IS NULL ORDER BY opened_at;
```

`host_id` is the sandbox's id at E2B.

## When something is wrong

- **A bot says `limit_reached`.** Its owner's daily limit for bots is spent, or
  set aside for runs in progress and other open browsers and computers.
- **A bot says `computer_busy`.** Another conversation of the same bot has its
  computer on, or E2B has no room for one more.
- **A bot says `owner_has_it`.** Its owner took control and didn't hand it back.
  The computer turns off when its time is up, 55 minutes at most.
- **Handing back says to try again.** E2B didn't answer, so links that can type
  couldn't be ended. The owner keeps the computer until it works.
- **A computer doesn't turn on.** Look for `E2B refused a request` in document
  storage's logs: 401 is a wrong key, 404 a template that is gone.
- **Computers stay on.** Look for `could not look after a computer`; it is tried
  again every 30 seconds.
