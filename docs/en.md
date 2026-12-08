# Bold Smart Lock

Unlock and lock your Bold smart locks from Gladys, follow their state and battery level, and use them in your scenes and dashboards.

## Requirements

- A Bold smart lock, installed and working in the Bold app.
- A **Bold Connect** next to the lock: Bold locks speak Bluetooth only, so Gladys reaches them through the Bold cloud and the Bold Connect. Without one, the lock shows up in Gladys (battery included) but cannot be opened remotely.
- The **remote opening** permission on the lock for your Bold account.
- An API **client ID** and **client secret** from Bold. Bold provides them on request to its support (as for Home Assistant): ask for "OAuth API access" for your own use.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Bold Smart Lock** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

1. Open the **Configuration** tab of the integration.
2. Click **Connect** once, even before you have the credentials: the connection status then shows the **redirect URI** of your Gladys. Give it to Bold support with your request: Bold registers it with your client ID.
3. Enter the **client ID** and the **client secret** Bold gave you, then **save**.
4. Click **Connect**: the Bold page opens. Sign in with your Bold account and allow Gladys.
5. Back in Gladys, the status reads "connected" and your locks appear in the **Discovery** tab: add them.

Other settings:

- **Refresh interval**: how often the battery and the Bold Connect are read (15 minutes by default, 5 minutes minimum: Bold limits the number of requests).
- **Low battery threshold**: level under which the "Bold lock battery low" scene trigger fires (20 % by default).

The **Test the Bold connection** button reads the Bold cloud at once and tells how many locks it found, or why it failed.

## Usage

Each lock is a Gladys device with two features:

- **Lock**: unlock it (Gladys asks Bold for a remote opening) and the door stays open for the activation time set in the Bold app, then locks itself again. Lock it to end the opening early. Bold does not report the bolt position: like in Home Assistant, the state reads "unlocked" during the activation time and "locked" otherwise.
- **Battery**: the battery level in %, as measured by the lock.

On the device cards, the badge shows **cloud** when a Bold Connect reaches the lock, **unreachable** when none does, and an orange dot when your account may not open the lock remotely.

## Scenes and dashboards

**Scene triggers**

- **Bold lock battery low**: the battery of a lock drops below the threshold of the configuration. Filter: the lock. Variable: `battery_level` (%).
- **Bold lock reachability changed**: a lock becomes reachable or unreachable through its Bold Connect. Filters: the lock, the new status (reachable, unreachable). Variable: `status` (`online` or `offline`).

A restart of the integration is not an event: the triggers fire on a change seen between two readings of the Bold cloud.

**Scene actions**

- **Unlock a Bold lock**: outputs `unlocked` (yes/no), `activation_seconds` and `error` (empty when it worked). A refusal from Bold (no Bold Connect, too many requests…) does not stop the scene: test `unlocked` in the next steps.
- **Lock a Bold lock**: outputs `locked` and `error`.
- **Refresh the Bold locks**: reads the cloud at once; outputs `lock_count` and `error`.

**Dashboard widget**

The **Bold lock** widget shows the chosen lock: its state and battery (live), whether its Bold Connect is online, the remote opening permission, the firmware status, and **Unlock** (with a confirmation) and **Lock** buttons.

## Privacy and security

The client secret and the Bold tokens are stored in the Gladys configuration of the integration, never written in the logs. The integration only talks to `api.boldsmartlock.com`, over HTTPS.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-bold-smart-lock/issues).
