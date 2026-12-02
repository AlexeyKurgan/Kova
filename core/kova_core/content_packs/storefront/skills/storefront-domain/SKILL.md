# Storefront domain

## Invariants

- Money is stored in integer minor units, never in floats.
- An order total is computed on the server and stored as an immutable snapshot.
- Product price, tax, shipping and discount are separate line items.
- Inventory is reserved before payment and released on failure or expiry.
- Every payment webhook is verified, idempotent and safe to retry.
- A cart can be merged from guest to customer without losing lines.
- Admin and customer identities are separate roles.

## Data model (minimum)

`products`, `variants`, `prices`, `inventory`, `carts`, `cart_items`, `orders`,
`order_items`, `payments`, `refunds`, `discounts`, `addresses`, `users`, `sessions`.

## Security

- Never trust a price or total sent by the client.
- Recompute totals on the server at checkout.
- Use parameterized queries or an ORM. No string-built SQL.
- Rate-limit login, reset, checkout and webhook endpoints.
- Do not store card data. Use the provider's hosted flow or tokenization.
- Log order state changes without logging secrets or full PII.
