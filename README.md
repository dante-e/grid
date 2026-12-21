# JSON Grid

[Open JSON Grid](https://www.jsongrid.dev/) · [User guide](docs/guide.md) · [Performance tests](benchmarks/README.md) · [Development](docs/development.md)

JSON Grid shows JSON and XML responses as tables in your browser. You can search nested records and copy a value or its path.

[![Search for timeout in orders.json, select the result for ORD-8040, and copy x[2].payment.result.](docs/grid-demo.gif)](https://www.jsongrid.dev/#example)

## Find a payment error

1. Open the [example orders](https://www.jsongrid.dev/#example).
2. Enter `timeout` in the search box.
3. Select the highlighted value.
4. Select **Copy path**.

The clipboard now contains `x[2].payment.result`. The index `2` identifies the third order (`ORD-8040`) in [orders.json](docs/orders.json).

## Data privacy

Your browser processes the document locally. **Copy share link** includes the full document, even if you select **Focus**. Anyone with the link can read the data.

To mask an order ID in a log and a JSON response, use [Input Kit](https://github.com/dante-e/input-kit#mask-an-order-id).

## Credits

[dante e.](https://github.com/dante-e) developed JSON Grid from [Igor Araujo’s json-grid](https://github.com/araujoigor/json-grid).

## License

JSON Grid is distributed under the [MIT License](LICENSE).
