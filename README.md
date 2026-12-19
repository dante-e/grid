# JSON Grid

[Open JSON Grid](https://www.jsongrid.dev/) · [User guide](docs/guide.md) · [Performance tests](benchmarks/README.md) · [Development](docs/development.md)

JSON Grid shows JSON and XML responses as tables in your browser. You can find a value and copy its path.

[![The payment result for order ORD-8040 is timeout. The path is x[2].payment.result.](public/grid.png)](https://www.jsongrid.dev/)

## Find a payment error

1. Download the [example file](docs/orders.json).
2. Open [JSON Grid](https://www.jsongrid.dev/).
3. Drag the file into the grid.
4. Enter `timeout` in the search box.
5. Select the highlighted value.
6. Select **Copy path**.

The clipboard now contains `x[2].payment.result`. The index `2` identifies the third order.

## Data privacy

Your browser processes the document locally. **Copy share link** includes the full document in the link. Anyone with the link can read the data.

## Credits

[dante e.](https://github.com/dante-e) developed JSON Grid from [Igor Araujo’s json-grid](https://github.com/araujoigor/json-grid).

## License

JSON Grid is distributed under the [MIT License](LICENSE).
