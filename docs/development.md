# Development

[Project overview](../README.md) · [Performance tests](../benchmarks/README.md)

## Start the application

Use Node.js 22.12 or a later version of Node.js 22. The project uses npm.

1. Open a terminal in the project directory.
2. Run `npm ci` to install the dependencies.
3. Run `npm run dev` to start Vite.
4. Open the address that Vite shows in the terminal.

## Test the application

1. Run `npm test -- --run` to start the unit tests.
2. Run `npm run build` to make the production files in `dist`.
3. Run `npx playwright install chromium` to install the test browser.
4. Run `npm run test:e2e` to test the production files.

Playwright starts a local server on port 4176. If another application uses this port, stop that application before the test.

## Deployment

GitHub Actions tests each pull request to `main`. After a push to `main`, the workflow runs the tests again. If the tests pass, the workflow publishes `dist` to GitHub Pages.

The [workflow file](../.github/workflows/pages.yml) specifies the deployment procedure. The [domain file](../public/CNAME) specifies the site address.
