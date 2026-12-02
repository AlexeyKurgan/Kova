# Storefront

This pack turns an e-commerce request into modules with acceptance criteria. It does not
force a framework, CMS or payment provider. Pick the stack in the project profile and record
the decision in `.hub/decisions.md`.

Payload is one optional admin/content recipe. It is not a complete commerce backend: cart,
checkout, orders, payments, inventory and discounts remain project code.

## Modules

auth, account, catalog, variants, cart, checkout, payments, orders, returns, discounts,
shipping, tax, admin, email, search, SEO, analytics, consent, error pages.

Start with the smallest set that can take a real order. Defer multi-vendor, multi-currency,
subscriptions and complex warehousing.
