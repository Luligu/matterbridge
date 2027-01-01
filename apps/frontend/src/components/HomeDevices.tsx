// oxlint-disable unicorn/no-negated-condition

// @mui/icons-material
import Battery1BarIcon from '@mui/icons-material/Battery1Bar';
import Battery2BarIcon from '@mui/icons-material/Battery2Bar';
import Battery3BarIcon from '@mui/icons-material/Battery3Bar';
import Battery4BarIcon from '@mui/icons-material/Battery4Bar';
import Battery5BarIcon from '@mui/icons-material/Battery5Bar';
import Battery6BarIcon from '@mui/icons-material/Battery6Bar';
import BatteryFullIcon from '@mui/icons-material/BatteryFull';
import ElectricalServicesIcon from '@mui/icons-material/ElectricalServices';
import LanguageIcon from '@mui/icons-material/Language';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import QrCode2 from '@mui/icons-material/QrCode2';
import SettingsIcon from '@mui/icons-material/Settings';
// @mui/material
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Tooltip from '@mui/material/Tooltip';
// React
import { useContext, useEffect, useState, useRef, useCallback, memo, type SyntheticEvent } from 'react';

import { basePath, debug, enableMobile } from '../appState';
import { type ApiSelectDevice, type ApiSettings, type WsMessageApiResponse, type ApiDevice, type ApiMatter, type ApiPlugin, type BridgeStatus } from '../utils/backendShared';
import { getQRColor } from '../utils/getQRColor';
import { useClickOrDoubleClick } from '../utils/useClickOrDoubleClick';
import { Connecting } from './Connecting';
import MbfTable, { type MbfTableColumn } from './MbfTable';
import { MbfWindow } from './MbfWindow';
import { UiContext } from './UiContext';
import { WebSocketContext } from './WebSocketProvider';

const localDebug = false; // Set to true to enable debug logs only in HomeDevices component

/**
 * Get the unique row ID for a device.
 * @param {MixedApiDevices} row - The device row.
 * @returns {string} A string in the format 'plugin::serial'.
 */
const getRowKey = (row: MixedApiDevices) => {
  return `${row.plugin}::${row.serialNumber}`;
};

const utf8Encoder = new TextEncoder();

// Truncate a string to a maximum number of UTF-8 bytes without splitting a character.
const truncateUtf8 = (value: string, maxBytes: number): string => {
  let bytes = 0;
  let result = '';
  for (const character of value) {
    bytes += utf8Encoder.encode(character).length;
    if (bytes > maxBytes) break;
    result += character;
  }
  return result;
};

// A configUrl that points to the frontend of the device's own plugin (/plugins/<pluginName> or ./plugins/<pluginName>, optionally followed by '/', '?' or '#') is shown in the dialog iframe instead of a new tab.
const isPluginFrontendUrl = (configUrl: string, pluginName: string) => {
  const prefix = `plugins/${pluginName}`;
  const path = configUrl.replace(/^\.?\//, '');
  if (path === configUrl || !path.startsWith(prefix)) return false;
  return ['', '/', '?', '#'].includes(path.charAt(prefix.length));
};

// A configUrl that points to the frontend of a different plugin is never opened: a plugin may only open its own frontend.
const isOtherPluginFrontendUrl = (configUrl: string, pluginName: string) => /^\.?\/plugins\//.test(configUrl) && !isPluginFrontendUrl(configUrl, pluginName);

const getBatteryIcon = (batteryLevel: number | undefined, fallbackIcon: typeof Battery6BarIcon) => {
  if (batteryLevel === undefined) return fallbackIcon;
  if (batteryLevel === 100) return BatteryFullIcon;
  if (batteryLevel >= 80) return Battery6BarIcon;
  if (batteryLevel >= 60) return Battery5BarIcon;
  if (batteryLevel >= 40) return Battery4BarIcon;
  if (batteryLevel >= 20) return Battery3BarIcon;
  if (batteryLevel >= 10) return Battery2BarIcon;
  return Battery1BarIcon;
};

interface ExtendedBaseRegisteredPlugin extends Omit<ApiPlugin, 'schemaJson' | 'configJson'> {
  schemaJson: { properties: { whiteList?: { selectFrom?: string } } };
  configJson: { whiteList: string[]; blackList: string[]; postfix?: string };
}

interface ApiDevicesWithSelected extends ApiDevice {
  selected?: boolean;
}

interface ApiSelectDevicesWithSelected extends ApiSelectDevice {
  selected?: boolean;
}

interface MixedApiDevices {
  plugin: string;
  type?: string;
  number?: number | undefined;
  id?: string | undefined;
  deviceName: string;
  serialNumber: string;
  productUrl?: string;
  configUrl?: string;
  uniqueId?: string;
  reachable?: boolean;
  powerSource?: 'ac' | 'dc' | 'ok' | 'warning' | 'critical';
  batteryLevel?: number;
  cluster?: string;
  matter?: ApiMatter;
  selected?: boolean;
  // 'device': from the authoritative /api/platform-devices roster of its plugin. 'select': a selectable-but-not-yet-registered
  // device, known only from /api/select-devices for its plugin. Lets each response type patch only the
  // rows it owns without touching or needing to know about the other's rows.
  origin: 'device' | 'select';
}

interface HomeDevicesProps {
  storeId: string | null;
  setStoreId: (id: string | null) => void;
}

/**
 * Starts with sending api/plugins to get the list of plugins.
 * For each plugin, if enabled, loaded and started, send api/platform-devices to get the authoritative list of the devices
 * registered by that plugin platform, and api/select-devices to get every device that plugin knows about, registered or not
 * (this is how a not-yet-registered but selectable device is discovered).
 * api/platform-devices fully owns the registered-device rows of its plugin: each response replaces them wholesale, since it is
 * always the richer, up-to-date source for anything already registered. api/select-devices only ever adds rows for devices its
 * response reports that aren't already covered by a registered-device row - in practice the not-yet-registered ones, since a
 * registered device it also reports is already present via api/platform-devices - and never touches a registered device's row.
 * Live updates (device reachability, checkbox selection, matter info) patch a single row directly.
 * The resulting list is displayed in a table.
 * The user can select/unselect devices using checkboxes. This sends /api/select or /api/unselect.
 * The user can open the configuration page of a device if configUrl is set.
 * The user can open a QR code dialog if the device has matter information.
 * Registered devices have an actions menu that opens confirmation dialogs before sending unregister or controller-name requests.
 * The user can configure the columns to display in the table.
 * The user can sort the table by clicking on the column headers. The sort state is saved in localStorage.
 * The user can see a footer with the number of registered devices, a loading message if plugins are not fully loaded, and a restart required message if needed.
 * @param {HomeDevicesProps} props - The component props (storeId and setStoreId).
 * @returns {React.JSX.Element} The rendered devices table.
 */
// oxlint-disable-next-line max-lines-per-function -- Keep the device table and its action handlers together.
function HomeDevices({ storeId, setStoreId }: HomeDevicesProps) {
  // Contexts
  const { online, sendMessage, addListener, removeListener, getUniqueId } = useContext(WebSocketContext);
  const { mobile, showConfirmCancelDialog, showConfirmCancelInputDialog, showSnackbarMessage } = useContext(UiContext);

  // States: `Registered devices: ${registeredCount.toString()}/${mixedDevices.length.toString()}`
  const [footerLeft, setFooterLeft] = useState('Waiting for the plugins to fully load...'); // Restart required state, used in the footer dx. Set by /api/settings response and restart_required and restart_not_required messages.
  const [footerRight, setFooterRight] = useState(''); // Restart required state, used in the footer dx. Set by /api/settings response and restart_required and restart_not_required messages.
  const [settings, setSettings] = useState<ApiSettings | null>(null); // Settings from /api/settings response
  const [plugins, setPlugins] = useState<ExtendedBaseRegisteredPlugin[]>([]);
  const [mixedDevices, setMixedDevices] = useState<MixedApiDevices[]>([]); // The table shows these: registered devices plus not-yet-registered selectable ones.
  const [selectedDeviceFrontend, setSelectedDeviceFrontend] = useState<{ name: string; path: string } | null>(null); // The device config page shown in the dialog iframe
  const [deviceMenu, setDeviceMenu] = useState<{ anchorEl: HTMLElement; device: MixedApiDevices } | null>(null);
  const [_status, setStatus] = useState<BridgeStatus>('inactive');

  // Refs
  const uniqueId = useRef(getUniqueId());

  const devicesColumns: MbfTableColumn<MixedApiDevices>[] = [
    {
      label: 'Plugin',
      id: 'plugin',
    },
    {
      label: 'Name',
      id: 'deviceName',
      required: true,
    },
    {
      label: 'Serial',
      id: 'serialNumber',
    },
    {
      label: 'Availability',
      id: 'availability',
      render: (value, rowKey, mixedDevice, _column) =>
        mixedDevice.reachable === true ? 'Online' : mixedDevice.reachable === false ? <span style={{ color: 'red' }}>Offline</span> : '',
      comparator: (rowA, rowB) => {
        const a = rowA.reachable === true ? 1 : rowA.reachable === false ? 0 : -1;
        const b = rowB.reachable === true ? 1 : rowB.reachable === false ? 0 : -1;
        return a - b;
      },
    },
    {
      label: 'Power',
      id: 'powerSource',
      render: (value, rowKey, mixedDevice, _column) => {
        if (mixedDevice.powerSource === 'ac' || mixedDevice.powerSource === 'dc') {
          return (
            <Tooltip title={mixedDevice.powerSource === 'ac' ? 'AC current' : 'DC current'}>
              <ElectricalServicesIcon fontSize="small" sx={{ color: 'var(--primary-color)' }} />
            </Tooltip>
          );
        } else if (mixedDevice.powerSource === 'ok') {
          const BatteryIcon = getBatteryIcon(mixedDevice.batteryLevel, Battery6BarIcon);
          if (mixedDevice.batteryLevel !== undefined) {
            return (
              <Tooltip title={`Battery level: ${mixedDevice.batteryLevel}%`}>
                <BatteryIcon fontSize="small" sx={{ color: 'green' }} />
              </Tooltip>
            );
          } else return <BatteryIcon fontSize="small" sx={{ color: 'gray' }} />;
        } else if (mixedDevice.powerSource === 'warning') {
          const BatteryIcon = getBatteryIcon(mixedDevice.batteryLevel, Battery3BarIcon);
          if (mixedDevice.batteryLevel !== undefined) {
            return (
              <Tooltip title={`Battery level: ${mixedDevice.batteryLevel}%`}>
                <BatteryIcon fontSize="small" sx={{ color: 'yellow' }} />
              </Tooltip>
            );
          } else return <BatteryIcon fontSize="small" sx={{ color: 'yellow' }} />;
        } else if (mixedDevice.powerSource === 'critical') {
          const BatteryIcon = getBatteryIcon(mixedDevice.batteryLevel, Battery1BarIcon);
          if (mixedDevice.batteryLevel !== undefined) {
            return (
              <Tooltip title={`Battery level: ${mixedDevice.batteryLevel}%`}>
                <BatteryIcon fontSize="small" sx={{ color: 'red' }} />
              </Tooltip>
            );
          } else return <BatteryIcon fontSize="small" sx={{ color: 'red' }} />;
        } else return <span></span>;
      },
    },
    /*
    {
      label: 'Url',
      id: 'configUrl',
      maxWidth: 150,
    },
    */
    {
      label: 'Actions',
      id: 'selected',
      required: true,
      // noSort: true,
      render: (value, rowKey, mixedDevice, _column) => (
        <div style={{ display: 'flex', flexDirection: 'row' }}>
          {mixedDevice.matter !== undefined ? (
            <Tooltip title="Show the QRCode or the fabrics" slotProps={{ popper: { modifiers: [{ name: 'offset', options: { offset: [30, 15] } }] } }}>
              <IconButton
                onClick={() =>
                  setStoreId(
                    storeId === mixedDevice.matter?.id ? (settings?.matterbridgeInformation.bridgeMode === 'bridge' ? 'Matterbridge' : null) : mixedDevice.matter?.id || null,
                  )
                }
                aria-label="Show the QRCode"
                sx={{ margin: 0, padding: 0, color: getQRColor(mixedDevice.matter) }}
              >
                <QrCode2 fontSize="small" />
              </IconButton>
            </Tooltip>
          ) : (
            <div style={{ width: '20px', height: '20px' }}></div>
          )}
          {mixedDevice.configUrl && !isOtherPluginFrontendUrl(mixedDevice.configUrl, mixedDevice.plugin) ? (
            <Tooltip
              title={
                isPluginFrontendUrl(mixedDevice.configUrl, mixedDevice.plugin)
                  ? 'Open the device page in the plugin frontend (double-click for a new tab)'
                  : 'Open the configuration page'
              }
              slotProps={{ popper: { modifiers: [{ name: 'offset', options: { offset: [30, 15] } }] } }}
            >
              <IconButton {...configUrlClick(mixedDevice)} aria-label="Open config url" sx={{ margin: 0, padding: 0 }}>
                {isPluginFrontendUrl(mixedDevice.configUrl, mixedDevice.plugin) ? <LanguageIcon fontSize="small" /> : <SettingsIcon fontSize="small" />}
              </IconButton>
            </Tooltip>
          ) : (
            <div style={{ width: '20px', height: '20px' }}></div>
          )}
          {mixedDevice.origin === 'device' ? (
            <Tooltip title="Device actions" slotProps={{ popper: { modifiers: [{ name: 'offset', options: { offset: [30, 15] } }] } }}>
              <IconButton
                onClick={(event) => setDeviceMenu({ anchorEl: event.currentTarget, device: mixedDevice })}
                aria-label="Device actions"
                aria-haspopup="menu"
                aria-controls={deviceMenu && getRowKey(deviceMenu.device) === rowKey ? 'device-actions-menu' : undefined}
                aria-expanded={deviceMenu && getRowKey(deviceMenu.device) === rowKey ? true : undefined}
                sx={{ margin: 0, padding: 0 }}
              >
                <MoreHoriz fontSize="small" />
              </IconButton>
            </Tooltip>
          ) : (
            <div style={{ width: '20px', height: '20px' }}></div>
          )}
          {mixedDevice.selected !== undefined ? (
            <Tooltip title="Select/unselect the device" slotProps={{ popper: { modifiers: [{ name: 'offset', options: { offset: [30, 15] } }] } }}>
              <Checkbox
                checked={mixedDevice.selected}
                onChange={(event) => handleCheckboxChange(event, mixedDevice)}
                sx={{ margin: '0', marginLeft: '5px', padding: '0' }}
                size="small"
              />
            </Tooltip>
          ) : (
            <div style={{ width: '20px', height: '20px' }}></div>
          )}
        </div>
      ),
    },
  ];

  // Function to determine if a device is selected based on the plugin's whiteList/blackList and selectFrom configuration
  const isSelected = useCallback(
    (device: ApiSelectDevicesWithSelected) => {
      // if (debug || localDebug) console.log(`HomeDevices isSelected: plugin ${device.plugin} name ${device.deviceName} serial ${device.serialNumber}`);
      device.selected = undefined;
      const plugin = plugins.find((p) => p.name === device.plugin);
      if (!plugin) {
        console.error(`HomeDevices isSelected: plugin ${device.plugin} not found for device ${device.deviceName} `);
        return device.selected;
      }
      const selectMode = plugin.schemaJson?.properties?.whiteList?.selectFrom;
      let postfix = plugin.configJson.postfix;
      if (postfix === '') postfix = undefined;
      if (plugin.hasWhiteList === true && plugin.hasBlackList === true && selectMode) {
        device.selected = true;
        if (
          selectMode === 'serial' &&
          plugin.configJson.whiteList &&
          plugin.configJson.whiteList.length > 0 &&
          plugin.configJson.whiteList.includes(postfix ? device.serialNumber.replace('-' + postfix, '') : device.serialNumber)
        )
          device.selected = true;
        if (
          selectMode === 'serial' &&
          plugin.configJson.whiteList &&
          plugin.configJson.whiteList.length > 0 &&
          !plugin.configJson.whiteList.includes(postfix ? device.serialNumber.replace('-' + postfix, '') : device.serialNumber)
        )
          device.selected = false;
        if (
          selectMode === 'serial' &&
          plugin.configJson.blackList &&
          plugin.configJson.blackList.length > 0 &&
          plugin.configJson.blackList.includes(postfix ? device.serialNumber.replace('-' + postfix, '') : device.serialNumber)
        )
          device.selected = false;
        if (selectMode === 'name' && plugin.configJson.whiteList && plugin.configJson.whiteList.length > 0 && plugin.configJson.whiteList.includes(device.deviceName))
          device.selected = true;
        if (selectMode === 'name' && plugin.configJson.whiteList && plugin.configJson.whiteList.length > 0 && !plugin.configJson.whiteList.includes(device.deviceName))
          device.selected = false;
        if (selectMode === 'name' && plugin.configJson.blackList && plugin.configJson.blackList.length > 0 && plugin.configJson.blackList.includes(device.deviceName))
          device.selected = false;
      }
      // if (debug || localDebug) console.log(`HomeDevices isSelected: plugin ${device.plugin} selectMode ${selectMode} postfix ${postfix} name ${device.deviceName} serial ${device.serialNumber} select ${device.selected}`);
      return device.selected;
    },
    [plugins],
  );

  // WebSocket message handler effect
  useEffect(() => {
    const handleWebSocketMessage = (msg: WsMessageApiResponse) => {
      // if (debug || localDebug) console.log('HomeDevices received WebSocket Message:', msg);
      // Broadcast messages
      // Broadcast messages refresh_required:'settings' | 'plugins' | 'devices' | 'matter'
      if (msg.method === 'refresh_required' && msg.response.changed !== 'matter') {
        if (msg.response.changed === 'plugins' && msg.response.lock) {
          if (debug || localDebug) console.log(`HomeDevices received refresh_required: changed=${msg.response.changed} lock=${msg.response.lock} skipping /api/plugins request`);
        } else {
          if (debug || localDebug) console.log(`HomeDevices received refresh_required: changed=${msg.response.changed} and sending /api/plugins request`);
          sendMessage({ id: uniqueId.current, sender: 'HomeDevices', method: '/api/plugins', src: 'Frontend', dst: 'Matterbridge', params: {} });
        }
      } else if (msg.method === 'refresh_required' && msg.response.changed === 'matter') {
        if (debug || localDebug) console.log(`HomeDevices received refresh_required: changed=${msg.response.changed} and setting matter id ${msg.response.matter?.id}`);
        setMixedDevices((prev) => {
          const i = prev.findIndex((d) => d.deviceName.replaceAll(' ', '') === msg.response.matter?.id);
          if (i < 0) {
            if (debug || localDebug) console.debug(`HomeDevices: matter id ${msg.response.matter?.id} not found`);
            return prev;
          }
          const next = [...prev];
          next[i] = { ...next[i], matter: msg.response.matter };
          if (debug || localDebug) console.log(`HomeDevices received refresh_required: changed=${msg.response.changed} and set matter id ${msg.response.matter?.id}`);
          return next;
        });
      } else if (msg.method === 'restart_required') {
        if (debug || localDebug) console.log('HomeDevices received restart_required');
        setFooterRight('Restart Required');
      } else if (msg.method === 'restart_not_required') {
        if (debug || localDebug) console.log('HomeDevices received restart_not_required');
        setFooterRight('');
      } else if (msg.method === 'matterbridge_status_update') {
        if (debug || localDebug) console.log(`HomeDevices received matterbridge_status_update: ${msg.response.status}`);
        setStatus(msg.response.status);
      } else if (msg.method === 'state_update') {
        if (msg.response.plugin && msg.response.serialNumber && msg.response.cluster.includes('BasicInformation') && msg.response.attribute === 'reachable') {
          if (debug || localDebug)
            console.log(`HomeDevices updating device reachability for plugin ${msg.response.plugin} serial ${msg.response.serialNumber} value ${msg.response.value}...`);
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion
          const reachable = msg.response.value as boolean;
          setMixedDevices((prev) => {
            const index = prev.findIndex((d) => d.plugin === msg.response.plugin && d.serialNumber === msg.response.serialNumber);
            if (index < 0) {
              if (debug || localDebug) console.warn(`HomeDevices: device to update not found for plugin ${msg.response.plugin} serial ${msg.response.serialNumber}`);
              return prev;
            }
            const next = [...prev];
            next[index] = { ...next[index], reachable };
            return next;
          });
          if (debug || localDebug)
            console.log(`HomeDevices updated device reachability for plugin ${msg.response.plugin} serial ${msg.response.serialNumber} value ${msg.response.value}`);
        }
      }
      // Local messages
      if (msg.id === uniqueId.current && msg.method === '/api/settings') {
        if (debug || localDebug) console.log(`HomeDevices (id: ${msg.id}) received settings:`, msg.response);
        setSettings(msg.response);
        setFooterRight(msg.response.matterbridgeInformation.restartRequired || msg.response.matterbridgeInformation.fixedRestartRequired ? 'Restart Required' : '');
        setStatus(msg.response.matterbridgeInformation.bridgeStatus);
      } else if (msg.id === uniqueId.current && msg.method === '/api/plugins') {
        if (debug || localDebug) console.log(`HomeDevices (id: ${msg.id}) received ${msg.response?.length} plugins:`, msg.response);
        if (msg.response) {
          // Check if all plugins are loaded and started and not in error state before continuing
          let running = true;
          for (const plugin of msg.response) {
            if (!plugin.enabled) continue;
            if (plugin.loaded !== true || plugin.started !== true /* || plugin.configured!==true */ || plugin.error === true) {
              running = false;
            }
          }
          if (!running) return; // Do nothing until all plugins are loaded and started and not in error state

          if (debug || localDebug) console.log(`HomeDevices reset plugins and mixedDevices, starting a fresh load cycle`);
          setFooterLeft('Loading devices...');
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion
          setPlugins(msg.response as unknown as ExtendedBaseRegisteredPlugin[]); // Store the plugins response
          setMixedDevices([]); // Full reload: start from a clean slate so a plugin that's no longer running doesn't leave stale rows behind.
          // Request the registered devices and the selected devices for each plugin
          let requested = 0;
          for (const plugin of msg.response) {
            if (plugin.enabled && plugin.loaded === true && plugin.started === true /* && plugin.configured===true */ && plugin.error !== true) {
              requested++;
              sendMessage({
                id: uniqueId.current,
                sender: 'HomeDevices',
                method: '/api/platform-devices',
                src: 'Frontend',
                dst: 'Matterbridge',
                params: { pluginName: plugin.name, extended: true },
              });
              if (debug || localDebug) console.log(`HomeDevices sent /api/platform-devices for plugin: ${plugin.name}`);
              sendMessage({ id: uniqueId.current, sender: 'HomeDevices', method: '/api/select-devices', src: 'Frontend', dst: 'Matterbridge', params: { plugin: plugin.name } });
              if (debug || localDebug) console.log(`HomeDevices sent /api/select-devices for plugin: ${plugin.name}`);
            }
          }
          if (requested === 0) setFooterLeft('Registered devices:'); // No running plugin: nothing to wait for
        }
      } else if (msg.id === uniqueId.current && msg.method === '/api/platform-devices') {
        if (debug || localDebug) console.log(`HomeDevices (id: ${msg.id}) received ${msg.response?.length} platform devices:`, msg.response);
        if (msg.response) {
          // /api/platform-devices is the authoritative roster of one plugin: every response, empty included, replaces all the
          // 'device'-origin rows of that plugin (added, updated, or dropped to match exactly what it reports), while
          // leaving 'select'-origin rows alone, except pruning any now superseded by a device that just got registered.
          const pluginName = msg.pluginName;
          const registered: MixedApiDevices[] = (msg.response as ApiDevicesWithSelected[]).map((device) =>
            Object.assign(device, { selected: isSelected(device), origin: 'device' as const }),
          );
          setFooterLeft(`Registering devices for ${pluginName}...`);
          setMixedDevices((prev) => {
            const registeredKeys = new Set(registered.map((d) => `${d.plugin}::${d.serialNumber}`));
            const keptRegistered = prev.filter((row) => row.origin === 'device' && row.plugin !== pluginName);
            const keptSelectOnly = prev.filter((row) => row.origin === 'select' && !registeredKeys.has(`${row.plugin}::${row.serialNumber}`));
            return [...keptRegistered, ...registered, ...keptSelectOnly];
          });
        }
        setFooterLeft('Registered devices:');
      } else if (msg.id === uniqueId.current && msg.method === '/api/select-devices') {
        if (debug || localDebug)
          console.log(
            `HomeDevices (id: ${msg.id}) received ${msg.response?.length} selectDevices for plugin ${msg.response && msg.response.length > 0 ? msg.response[0].plugin : 'without select devices'}:`,
            msg.response,
          );
        if (msg.response && msg.response.length > 0) {
          const pluginName = msg.response[0].plugin;
          // console.log(`HomeDevices registering selected devices for plugin ${pluginName}`);
          // const start = new Date();
          setFooterLeft(`Registering selected devices for ${pluginName}...`);
          setMixedDevices((prev) => {
            // This response lists every device the plugin knows, registered or not. Drop this plugin's
            // previous select-only rows, then add back only the devices not already covered by a
            // 'device'-origin row - the ones this plugin also reports as registered are skipped, since
            // api/platform-devices already has the richer, authoritative row for them.
            const withoutStaleSelectOnly = prev.filter((row) => !(row.origin === 'select' && row.plugin === pluginName));
            const registeredRows = withoutStaleSelectOnly.filter((row) => row.origin === 'device');
            const newSelectOnlyRows: MixedApiDevices[] = (msg.response as ApiSelectDevicesWithSelected[])
              .filter((device) => !registeredRows.some((row) => row.plugin === device.plugin && row.serialNumber.includes(device.serialNumber)))
              .map((device) => Object.assign(device, { selected: isSelected(device), origin: 'select' as const }));
            return [...withoutStaleSelectOnly, ...newSelectOnlyRows];
          });
          setFooterLeft('Registered devices:');
          // const stop = new Date();
          // console.log(`HomeDevices registered selected devices for plugin ${pluginName} (took ${stop.getTime() - start.getTime()} ms)`);
        }
      }
    };

    addListener(handleWebSocketMessage, uniqueId.current);
    if (debug || localDebug) console.log(`HomeDevices added WebSocket listener id ${uniqueId.current}`);

    return () => {
      removeListener(handleWebSocketMessage);
      if (debug || localDebug) console.log(`HomeDevices removed WebSocket listener`);
    };
  }, [addListener, removeListener, sendMessage, isSelected]);

  // Refresh counts from the updated rows while preserving waiting and loading messages.
  let displayFooterLeft = footerLeft;
  if (footerLeft.startsWith('Registered devices:')) {
    const registeredCount = mixedDevices.filter((device) => device.origin === 'device').length;
    displayFooterLeft = `Registered devices: ${registeredCount}/${mixedDevices.length}`;
  }

  // Send API requests when online or mounting
  useEffect(() => {
    if (online) {
      if (debug || localDebug) console.log('HomeDevices sending /api/settings and /api/plugins requests');
      sendMessage({ id: uniqueId.current, sender: 'HomeDevices', method: '/api/settings', src: 'Frontend', dst: 'Matterbridge', params: {} });
      // oxlint-disable-next-line react/set-state-in-effect -- Reset the footer when connecting so stale device counts are not shown while awaiting the refreshed plugin list.
      setFooterLeft('Loading plugins...');
      sendMessage({ id: uniqueId.current, sender: 'HomeDevices', method: '/api/plugins', src: 'Frontend', dst: 'Matterbridge', params: {} });
    }
  }, [online, sendMessage]);

  // Handle checkbox change to select/unselect a device
  const handleCheckboxChange = (event: React.ChangeEvent<HTMLInputElement>, device: MixedApiDevices) => {
    if (debug || localDebug) console.log(`handleCheckboxChange: checkbox changed to ${event.target.checked} for device ${device.deviceName} serial ${device.serialNumber}`);
    const selected = event.target.checked;
    setMixedDevices((prev) => {
      const index = prev.findIndex((d) => d.plugin === device.plugin && d.serialNumber === device.serialNumber);
      // v8 ignore next -- just a logical check for index existence
      if (index < 0) {
        console.error(`handleCheckboxChange: device ${device.deviceName} serial ${device.serialNumber} not found in mixedDevices`);
        return prev;
      }
      const next = [...prev];
      next[index] = { ...next[index], selected };
      return next;
    });
    if (event.target.checked) {
      sendMessage({
        id: uniqueId.current,
        sender: 'HomeDevices',
        method: '/api/select',
        src: 'Frontend',
        dst: 'Matterbridge',
        params: { pluginName: device.plugin, serialNumber: device.serialNumber, deviceName: device.deviceName },
      });
    } else {
      sendMessage({
        id: uniqueId.current,
        sender: 'HomeDevices',
        method: '/api/unselect',
        src: 'Frontend',
        dst: 'Matterbridge',
        params: { pluginName: device.plugin, serialNumber: device.serialNumber, deviceName: device.deviceName },
      });
    }
  };

  // Open the device configuration page. When the configUrl points to the frontend of the device's own plugin (/plugins/<pluginName> or ./plugins/<pluginName>), show it in the dialog iframe (or in a new tab when newTab is true), otherwise open it in a new tab.
  const handleConfigUrl = (device: MixedApiDevices, newTab = false) => {
    if (debug || localDebug) console.log('handleConfigUrl device:', device.deviceName, 'configUrl:', device.configUrl);
    if (!device.configUrl || isOtherPluginFrontendUrl(device.configUrl, device.plugin)) return;
    if (isPluginFrontendUrl(device.configUrl, device.plugin)) {
      // Strip leading '/' or './' (e.g. '/plugins/my-plugin' or './plugins/my-plugin' -> 'plugins/my-plugin') so basePath can be prepended cleanly:
      // - Standard: '/' + 'plugins/my-plugin' -> '/plugins/my-plugin'
      // - Ingress:  '/api/hassio_ingress/<token>/' + 'plugins/my-plugin' -> '/api/hassio_ingress/<token>/plugins/my-plugin'
      const pluginFrontendPath = `${basePath}${device.configUrl.replace(/^\.?\//, '')}`;
      // Parse into a URL object to isolate pathname from search parameters and hash:
      // - Standard: '/plugins/my-plugin?device=test1' -> pathname: '/plugins/my-plugin', search: '?device=test1'
      // - Ingress:  '/api/hassio_ingress/<token>/plugins/my-plugin?device=test1' -> pathname: '/api/hassio_ingress/<token>/plugins/my-plugin', search: '?device=test1'
      const pluginFrontendUrl = new URL(pluginFrontendPath, window.location.origin);
      // Add trailing slash to the pathname if missing:
      // - Standard: '/plugins/my-plugin' -> '/plugins/my-plugin/'
      // - Ingress:  '/api/hassio_ingress/<token>/plugins/my-plugin' -> '/api/hassio_ingress/<token>/plugins/my-plugin/'
      if (!pluginFrontendUrl.pathname.endsWith('/')) pluginFrontendUrl.pathname += '/';
      // Reassemble the path with the trailing slash, leaving query string and hash untouched:
      // - Standard: '/plugins/my-plugin/' + '?device=test1' -> '/plugins/my-plugin/?device=test1'
      // - Ingress:  '/api/hassio_ingress/<token>/plugins/my-plugin/' + '?device=test1' -> '/api/hassio_ingress/<token>/plugins/my-plugin/?device=test1'
      const pluginFrontendPathWithTrailingSlash = `${pluginFrontendUrl.pathname}${pluginFrontendUrl.search}${pluginFrontendUrl.hash}`;
      if (debug || localDebug)
        console.log(
          'handleConfigUrl opening plugin frontend for device:',
          device.deviceName,
          'basePath:',
          basePath,
          'configUrl:',
          device.configUrl,
          'computed pluginFrontendPath:',
          pluginFrontendPathWithTrailingSlash,
        );
      if (newTab) window.open(pluginFrontendPathWithTrailingSlash, '_blank');
      else setSelectedDeviceFrontend({ name: device.deviceName, path: pluginFrontendPathWithTrailingSlash });
    } else {
      window.open(device.configUrl, '_blank');
    }
  };

  const handleUnregisterDevice = (device: MixedApiDevices) => {
    setDeviceMenu(null);
    console.log(`handleUnregisterDevice: plugin ${device.plugin} name ${device.deviceName} serial ${device.serialNumber}`);
    showConfirmCancelDialog(
      'Reset device and restart',
      `Reset device "${device.deviceName}" from plugin "${device.plugin}"? This will temporarily remove the device from the controller and you may lose the controller configuration.`,
      'unregister-device',
      () => {
        console.log(`handleUnregisterDevice confirmed: plugin ${device.plugin} name ${device.deviceName} serial ${device.serialNumber}`);
        if (!device.uniqueId) {
          console.error(`handleUnregisterDevice: missing uniqueId for plugin ${device.plugin} name ${device.deviceName} serial ${device.serialNumber}`);
          showSnackbarMessage('Cannot reset device: missing unique ID.', 5, 'error');
          return;
        }
        sendMessage({
          id: uniqueId.current,
          sender: 'HomeDevices',
          method: '/api/unregister-device',
          src: 'Frontend',
          dst: 'Matterbridge',
          params: { pluginName: device.plugin, serialNumber: device.serialNumber, uniqueId: device.uniqueId },
        });
      },
      () => console.log(`handleUnregisterDevice canceled: plugin ${device.plugin} name ${device.deviceName} serial ${device.serialNumber}`),
    );
  };

  const handleControllerName = (device: MixedApiDevices) => {
    setDeviceMenu(null);
    console.log(`handleControllerName: plugin ${device.plugin} name ${device.deviceName} serial ${device.serialNumber}`);
    showConfirmCancelInputDialog(
      'Rename the device on the controller',
      `Enter a controller name for the device "${device.deviceName}" from plugin "${device.plugin}".`,
      truncateUtf8(device.deviceName, 32),
      (value) => {
        console.log(`handleControllerName confirmed: plugin ${device.plugin} name ${device.deviceName} serial ${device.serialNumber} to controller name ${value}`);
        if (!device.uniqueId) {
          console.error(`handleControllerName: missing uniqueId for plugin ${device.plugin} name ${device.deviceName} serial ${device.serialNumber}`);
          showSnackbarMessage('Cannot rename device: missing unique ID.', 5, 'error');
          return;
        }
        if (!value || utf8Encoder.encode(value).length > 32) {
          showSnackbarMessage('The controller name must be 1 to 32 UTF-8 bytes long', 5, 'warning');
          return;
        }
        sendMessage({
          id: uniqueId.current,
          sender: 'HomeDevices',
          method: '/api/rename-device',
          src: 'Frontend',
          dst: 'Matterbridge',
          params: { pluginName: device.plugin, serialNumber: device.serialNumber, uniqueId: device.uniqueId, label: value },
        });
      },
      () => console.log(`handleControllerName canceled: plugin ${device.plugin} name ${device.deviceName} serial ${device.serialNumber}`),
      'Controller name',
    );
  };

  // A single click opens the plugin frontend in the dialog iframe, a double click opens it in a new tab
  const configUrlClick = useClickOrDoubleClick(
    (device: MixedApiDevices) => handleConfigUrl(device),
    (device: MixedApiDevices) => handleConfigUrl(device, true),
  );

  const handleDeviceFrontendLoad = (event: SyntheticEvent<HTMLIFrameElement>) => {
    const iframeDocument = event.currentTarget.contentDocument;
    if (!iframeDocument?.head) return;

    const computedStyle = getComputedStyle(document.body);
    const primaryColor = computedStyle.getPropertyValue('--primary-color').trim() || '#0d6efd';
    const backgroundColor = computedStyle.getPropertyValue('--div-bg-color').trim() || '#111111';

    iframeDocument.getElementById('matterbridge-plugin-scrollbar-style')?.remove();
    const style = iframeDocument.createElement('style');
    style.id = 'matterbridge-plugin-scrollbar-style';
    style.textContent = `
      html,
      body {
        background-color: ${backgroundColor};
        scrollbar-width: thin;
        scrollbar-color: ${primaryColor} ${backgroundColor};
      }

      ::-webkit-scrollbar {
        width: 10px;
      }

      ::-webkit-scrollbar-thumb {
        background: ${primaryColor};
        border-radius: 5px;
      }

      ::-webkit-scrollbar-track {
        background: ${backgroundColor};
      }
    `;
    iframeDocument.head.appendChild(style);
  };

  if (debug || localDebug) console.log('HomeDevices rendering...');
  if (!online) {
    return <Connecting />;
  }
  return (
    <>
      <MbfWindow style={{ flex: '1 1 auto' }}>
        <MbfTable name="Devices" getRowKey={getRowKey} rows={mixedDevices} columns={devicesColumns} footerLeft={displayFooterLeft} footerRight={footerRight} />
      </MbfWindow>
      <Menu
        id="device-actions-menu"
        anchorEl={deviceMenu?.anchorEl}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        open={deviceMenu !== null}
        onClose={() => setDeviceMenu(null)}
      >
        <MenuItem onClick={() => deviceMenu && handleUnregisterDevice(deviceMenu.device)}>Reset device...</MenuItem>
        <MenuItem onClick={() => deviceMenu && handleControllerName(deviceMenu.device)}>Change controller name...</MenuItem>
      </Menu>
      <Dialog
        open={selectedDeviceFrontend !== null}
        onClose={() => setSelectedDeviceFrontend(null)}
        slotProps={{
          paper: {
            sx: {
              width: enableMobile && mobile ? '100vw' : '75vw',
              height: enableMobile && mobile ? '100vh' : '75vh',
              maxWidth: enableMobile && mobile ? '100vw' : '75vw',
              maxHeight: enableMobile && mobile ? '100vh' : '75vh',
              margin: enableMobile && mobile ? '0px' : undefined,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              backgroundColor: 'var(--div-bg-color)',
            },
          },
        }}
      >
        <DialogContent style={{ display: 'flex', flex: '1 1 auto', minHeight: 0, padding: '0px', margin: '0px', overflow: 'hidden', backgroundColor: 'var(--div-bg-color)' }}>
          {selectedDeviceFrontend && (
            // Plugin frontends are same-origin app content needing scripts + same-origin access (WebSocket/storage); a restrictive sandbox would break them.
            // oxlint-disable-next-line react/iframe-missing-sandbox
            <iframe
              title={`${selectedDeviceFrontend.name} frontend`}
              src={selectedDeviceFrontend.path}
              onLoad={handleDeviceFrontendLoad}
              style={{ display: 'block', flex: '1 1 auto', width: '100%', height: '100%', border: 'none', backgroundColor: 'var(--div-bg-color)' }}
            />
          )}
        </DialogContent>
        <DialogActions sx={{ flex: '0 0 auto', justifyContent: 'center' }}>
          <Button onClick={() => setSelectedDeviceFrontend(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export default memo(HomeDevices);
