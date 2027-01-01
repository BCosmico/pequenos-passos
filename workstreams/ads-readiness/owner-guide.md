# Before you turn ads on

A guide for the site owner. Everything here is optional until you want ads. The site works the same without them. This is not legal or tax advice.

## 1. Approve the release, with ads off

This puts the new weather source, map, credits and privacy page online. Read the privacy page first: it speaks in your name.

## 2. Decide about 35 place details

The place lists are fine for ads. But 35 of the 70 extra details (parking, shade, café, pushchair entrance) came from websites that forbid commercial use, or whose terms we could not read. See the [audit](audit.md#open-items-and-removals).

With ads on, the site leaves those details out by itself. To show them next to ads, get written permission first (Cascais council, Gulbenkian), or read the terms yourself (Lisbon council, its libraries, EMEL, the Zoo). Then ask an agent to add the source to the cleared list. The only confirmed pushchair entrance is one of the 35.

Cascais's terms also limit use to personal purposes, which could apply to today's site without ads. Removing its 18 details now is the cautious choice.

## 3. Decide what the site says about you

- **Who runs it.** Portuguese law (DL 7/2004, article 10) asks online services to identify themselves. Ask an accountant or lawyer which details you must show.
- **Contact address.** Use one made for this site. Set it as the repository variable `PUBLIC_CONTACT_EMAIL`. It becomes public, and it also turns on the comment emails. Without it, the privacy page says there is no contact address, which is not enough once ads are on.
- Ask an accountant how to declare the income before the first payment.

## 4. Choose the new address

Ads should not run on today's address. GitHub's rules make it a grey area, and the `ads.txt` file that advertisers look for cannot sit in the right place there.

- **Free:** a Cloudflare Pages address, such as `name.pages.dev`.
- **Your own domain:** roughly €10–30 a year, and it looks more trustworthy.

Steps are in [hosting](../../docs/hosting.md#cloudflare-pages-job-off). Two things to know:

- **Saved places do not move by themselves.** Each visitor starts empty at the new address. Ask for a transfer link first, or accept the loss.
- **Both addresses stay online.** Decide what the old one should do, such as pointing visitors to the new one. That is a separate task.

## 5. Open AdSense

You must be 18 or over. Google may refuse the site: it wants original, substantial content, and ours is mostly open data.

1. Set the repository variable `PUBLIC_ADSENSE_CLIENT` to your ID (`ca-pub-` and 16 digits) and run the workflow. This publishes `ads.txt` and shows no ad yet.
2. Add the new address in AdSense and verify it with the `ads.txt` option.
3. Under **Privacy & messaging**, create the European message. Choose the version with **three buttons**, so that "Do not consent" is as easy as "Consent". The two-button version has no refusal button.
4. Turn on **non-personalised ads** for Europe in the account too. The site already asks for them.
5. Keep **Auto ads off**. Otherwise Google can place more ads, in places we promised to avoid.
6. Block sensitive categories, such as gambling, alcohol and dating.
7. State that the site is **not directed at children**. It is for parents.
8. Create one display ad unit and copy its slot number.

**One thing to accept or refuse:** Google's own code shows the consent message, so Google receives each visitor's IP address before they choose. The privacy page says so. If you don't want that, another certified consent tool is needed first.

## 6. Turn ads on

1. Set the repository variable `PUBLIC_ADSENSE_SLOT` to the slot number and run the workflow.
2. Open the new address on your phone and check:
   - the consent message appears, and refusing works;
   - one ad, labelled "Publicidade", after the sixth place;
   - "Privacidade e cookies" at the bottom reopens the choice;
   - directions, favourites and filters work as before.
3. Never tap your own ads. Google can close the account for it.

## Turn ads off again

Delete `PUBLIC_ADSENSE_CLIENT` and run the workflow. The ad, Google's code and `ads.txt` disappear with that update.
