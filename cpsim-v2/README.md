# CPSIM-V2: OCPP 1.6J ChargePoint Simulator

Multi-ChargePoint simulator for OCPP 1.6J protocol testing. Supports up to 10,000 ChargePoints with 20 connectors each.

## Features

- **Multi-ChargePoint Support** - Create and manage multiple ChargePoints simultaneously
- **OCPP 1.6J Compliant** - Full protocol support including MeterValues, StatusNotification, RemoteStart/Stop
- **Real-time Meter Values** - Voltage, Current, Power, SoC, Energy display
- **EV Simulation** - Plug In/Out, RFID scan, Fault simulation
- **Target SoC** - Auto-disconnect when battery reaches target percentage
- **OCPP-style Logs** - View CP to CS and CS to CP messages with payload
- **Auto-save Configuration** - Settings saved to localStorage automatically

## Quick Start

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build
```

Open http://localhost:5173 in your browser.

## Usage

### 1. Create ChargePoint

Click **"+ Add ChargePoint"** button:

**Single Mode:**
- Enter ChargePoint ID (e.g., `station-01`)
- Configure endpoint URL, vendor, model
- Set charging power (kW) and battery capacity (kWh)
- Set Initial SoC and Target SoC

**Bulk Mode:**
- Set prefix (e.g., `CP-`)
- Set start index and count
- Create multiple ChargePoints at once

### 2. Connect to OCPP Server

Click **"Connect"** button on ChargePoint card. The simulator will:
1. Establish WebSocket connection
2. Send BootNotification
3. Start Heartbeat interval

### 3. Simulate Charging Session

#### Step 1: Plug In
Click **"Plug In"** button. Connector status changes to `Preparing`.

#### Step 2: RFID Scan
Enter idTag and click **"RFID Scan"**. The simulator will:
1. Send Authorize request
2. If accepted, send StartTransaction
3. Wait 5 seconds countdown
4. Start charging (status: `Charging`)

#### Step 3: Monitor Charging
During charging, view real-time values:
- **Energy** (Wh) - Total energy delivered
- **Voltage** (V) - DC voltage (~400V)
- **Current** (A) - Charging current
- **Power** (W) - Active power
- **Battery** (%) - State of Charge
- **Charged** (kWh) - Energy in this session

#### Step 4: Stop Charging
Charging stops automatically when Target SoC is reached, or:
- Click **"Stop Transaction"** button
- Receive RemoteStopTransaction from server

#### Step 5: Plug Out
When status is `Finishing`, click **"Plug Out"** to return to `Available`.

### 4. Edit Configuration

Click **"Edit"** button on ChargePoint card to modify:
- Endpoint URL
- Vendor / Model
- Charging Power (kW)
- Battery Capacity (kWh)
- Initial / Target SoC

Changes are saved automatically.

### 5. View OCPP Logs

The log panel shows all OCPP messages:
- **CP to CS** (green) - Messages sent to Central System
- **CS to CP** (blue) - Messages received from Central System

Each log shows timestamp, action name, and JSON payload.

## OCPP Messages Supported

### Initiated by ChargePoint (CP to CS)
| Message | Description |
|---------|-------------|
| BootNotification | Register ChargePoint with server |
| Heartbeat | Keep-alive message |
| Authorize | Validate idTag |
| StartTransaction | Begin charging session |
| StopTransaction | End charging session |
| StatusNotification | Report connector status |
| MeterValues | Send meter readings |

### Initiated by Central System (CS to CP)
| Message | Description |
|---------|-------------|
| RemoteStartTransaction | Start charging remotely |
| RemoteStopTransaction | Stop charging remotely |
| Reset | Reset ChargePoint |
| UnlockConnector | Unlock connector |
| ChangeAvailability | Change connector availability |
| ChangeConfiguration | Update configuration |
| GetConfiguration | Get configuration |
| TriggerMessage | Trigger specific message |
| ClearCache | Clear authorization cache |

## MeterValues Format

MeterValues are sent every 5 seconds during charging:

```json
{
  "connectorId": 1,
  "transactionId": 12345,
  "meterValue": [{
    "timestamp": "2025-03-08T14:12:06.140Z",
    "sampledValue": [
      {"value": "70.0", "measurand": "Current.Import", "unit": "A", "location": "Outlet"},
      {"value": "17691590.723", "measurand": "Energy.Active.Import.Register", "unit": "Wh", "location": "Outlet"},
      {"value": "24969.0", "measurand": "Power.Active.Import", "unit": "W", "location": "Outlet"},
      {"value": "356.7", "measurand": "Voltage", "unit": "V", "location": "Outlet"},
      {"value": "87", "measurand": "SoC", "unit": "Percent", "location": "EV"},
      {"value": "60000", "measurand": "Power.Offered", "unit": "W", "location": "Outlet"}
    ]
  }]
}
```

## State Machine

```
Available --> Preparing --> Charging --> SuspendedEV --> Finishing --> Available
    |             |            |              |              |
    |             |            |              |              |
    +-- Faulted <-+-- Faulted -+-- Faulted ---+-- Faulted --+
```

| State | Description |
|-------|-------------|
| Available | Ready for new session |
| Preparing | Cable plugged in, waiting for authorization |
| Charging | Active charging session |
| SuspendedEV | EV paused charging (Target SoC reached) |
| Finishing | Transaction stopped, waiting for cable removal |
| Faulted | Error state |

## Configuration

Default configuration can be modified in `src/stores/chargePointStore.ts`:

```typescript
const defaultConfig = {
  endpointUrl: 'wss://your-ocpp-server/ocpp',
  vendor: 'Your-Company',
  model: 'Your-Model',
  connectorCount: 2,
  chargingPowerKw: 50,
  initialSoC: 10,
  targetSoC: 80,
  batteryCapacityKwh: 60,
};
```

## Tech Stack

- **Vue 3** - Composition API
- **Vite** - Build tool
- **Pinia** - State management
- **TypeScript** - Type safety
- **WebSocket** - OCPP communication

## License

MIT
