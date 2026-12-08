# Bold Smart Lock

Unlock and lock your Bold smart locks from Gladys, follow their state and battery level, and use them in scenes and dashboards.

_Déverrouillez et verrouillez vos serrures Bold depuis Gladys, suivez leur état et leur batterie._

Bold locks speak Bluetooth only: Gladys reaches them through the Bold cloud (`api.boldsmartlock.com`) and a **Bold Connect**, the same way as the Home Assistant integration. You need an API client ID and secret from Bold support: see the [documentation](docs/en.md).

- **Devices**: one per lock, with a lock feature (remote unlock / lock) and the battery level.
- **Scenes**: triggers "battery low" and "reachability changed", actions "unlock", "lock" and "refresh".
- **Dashboard**: a "Bold lock" widget with the state, the battery and Unlock / Lock buttons.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: first version, awaiting publication. Follow the progress in the [issues](https://github.com/prohand/gladys-bold-smart-lock/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Bold Smart Lock** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Layout: `index.js` starts the SDK client, `src/app.js` registers the handlers, `src/service.js` holds the logic, `src/bold.js` is the Bold cloud client, `src/devices/lock.js` the device payload, `src/scenes.js` and `src/widgets.js` the scene actions and the widget. The tests run against the SDK's fake Gladys and a fake Bold cloud (`test/helpers/fakeBold.js`): no network.

Edit in the browser: https://github.dev/prohand/gladys-bold-smart-lock · Open in a codespace: https://codespaces.new/prohand/gladys-bold-smart-lock

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-bold-smart-lock:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
