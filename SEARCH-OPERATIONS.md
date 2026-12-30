# Search reporting

Open /admin/search-insights with an administrator account. The page calculates attributed reservations created in the last 30 days. Confirmed value sums confirmed reservations and does not reconcile refunds. Enquiries without a recognized AI referral are excluded. The fleet audit runs on each visit. Review any flagged facts with the supplier before editing a listing.

## Optional search accounts

Use server environment variables in the Payload host. Keep secrets out of public frontend settings and Git. Restart after updating them.

- Google Search Console. Enable the Search Console API for a Google service account. Grant that account read access to the verified property. Set BTB_GSC_CLIENT_EMAIL and BTB_GSC_PRIVATE_KEY using the service account credentials. BTB_GSC_PROPERTY defaults to sc-domain:bookthatboat.com. For a URL-prefix property enter its exact URL including the trailing slash.
- Bing Webmaster Tools. Configure BTB_BING_WEBMASTER_KEY and, if needed, BTB_BING_PROPERTY. The default site is https://www.bookthatboat.com/. Bing's traffic report may cover multiple search surfaces. It does not count recommendations.
- Frontend. The frontend uses G-8DQVZQTQTS on bookthatboat.com and www.bookthatboat.com after consent. Set NEXT_PUBLIC_BTB_GA_ID to a separate test stream for previews or off to disable tracking. Rebuild the frontend. Visitors can allow or decline analytics in the footer. A WhatsApp click is distinct from a recorded booking.

## Monthly snapshots

The production Payload process checks the current Dubai month on initialization and every 12 hours while active. It saves the first successful nonempty snapshot per month in btb_monthly_prices. A unique month key makes restarts idempotent. Set BTB_MONTHLY_PRICES=false to disable new snapshots, or true to enable in development. The endpoint /api/fleet-price-history returns the latest 12 snapshots with day, month, qualifying listing count, mean and median hourly rates. The website fetches these aggregates hourly. There is no historical backfill. If a host sleeps, the next snapshot depends on a server wake-up.

## Release checks

Run node scripts/test-search-insights.mjs, node scripts/test-review-hooks.mjs and node scripts/test-charter-operations.mjs on Node 22.18 or later. Check dashboard access, monthly totals and a synthetic pending enquiry on a staging database. The review job uses https://g.page/r/Ca4wENJl2NwDEBM/review by default. BTB_REVIEW_URL can override it. Staff approval, Graph credentials, the send command and BTB_SEND_REVIEWS=yes are still required. Never run it against a customer database for testing.
