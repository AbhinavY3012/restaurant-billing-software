import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import TcpSocket from 'react-native-tcp-socket';
import {
  DiscoveredPrinter,
  PrinterAdapter,
  UnifiedPrinterService,
} from '@billing/printer-core';
import type { PrinterConfig } from '@billing/shared-types';

/**
 * 1. Bluetooth Thermal Printer Adapter
 * - Android: Checks Bluetooth availability, requests BLUETOOTH_SCAN / BLUETOOTH_CONNECT permissions,
 *   scans classic/BLE thermal printers via BluetoothManager, connects & writes ESC/POS bytes.
 * - iOS: Uses BLE GATT (BleManager) for compatible BLE printers; flags non-MFi classic printers clearly.
 */
class MobileBluetoothPrinterAdapter implements PrinterAdapter {
  readonly type = 'bluetooth' as const;
  private connectedAddress: string | null = null;

  private async requestAndroidBluetoothPermissions(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    const apiLevel = Number(Platform.Version);
    if (apiLevel >= 31) {
      const granted = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      ]);
      return Object.values(granted).every((v) => v === PermissionsAndroid.RESULTS.GRANTED);
    }
    const loc = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
    return loc === PermissionsAndroid.RESULTS.GRANTED;
  }

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    if (Platform.OS === 'android') {
      const { BluetoothManager } = NativeModules;
      if (!BluetoothManager) {
        return { available: false, reason: 'Bluetooth native module not linked.' };
      }
      const ok = await this.requestAndroidBluetoothPermissions();
      return ok
        ? { available: true }
        : { available: false, reason: 'Bluetooth permissions denied by user.' };
    }
    // iOS: BLE only unless MFi SDK is integrated
    return {
      available: true,
      reason: 'iOS supports BLE thermal printers. Classic Bluetooth printers require MFi-certified hardware.',
    };
  }

  async scan(): Promise<DiscoveredPrinter[]> {
    const avail = await this.isAvailable();
    if (!avail.available) throw new Error(avail.reason);

    if (Platform.OS === 'android') {
      const { BluetoothManager } = require('react-native-bluetooth-escpos-printer');
      const raw = await BluetoothManager.scanDevices();
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const list = [...(parsed.paired || []), ...(parsed.found || [])];
      return list.map((d: any) => ({
        name: d.name || 'Bluetooth Printer',
        address: d.address,
        type: 'bluetooth',
        supported: true,
      }));
    }

    // iOS BLE scan via react-native-ble-plx
    const { BleManager } = require('react-native-ble-plx');
    const ble = new BleManager();
    const discovered: DiscoveredPrinter[] = [];
    await new Promise<void>((resolve) => {
      ble.startDeviceScan(null, null, (err: any, dev: any) => {
        if (err || !dev) return;
        if (!discovered.some((x) => x.address === dev.id)) {
          discovered.push({
            name: dev.name || 'BLE Printer',
            address: dev.id,
            type: 'bluetooth',
            supported: Boolean(dev.isConnectable),
            reason: dev.isConnectable ? undefined : 'Non-connectable / classic MFi required on iOS',
          });
        }
      });
      setTimeout(() => {
        ble.stopDeviceScan();
        ble.destroy();
        resolve();
      }, 3500);
    });
    return discovered;
  }

  async connect(printer: PrinterConfig): Promise<void> {
    if (Platform.OS === 'android') {
      const { BluetoothManager } = require('react-native-bluetooth-escpos-printer');
      await BluetoothManager.connect(printer.address);
      this.connectedAddress = printer.address;
      return;
    }
    throw new Error('On iOS, connect via BLE GATT characteristic or manufacturer MFi SDK.');
  }

  async disconnect(): Promise<void> {
    this.connectedAddress = null;
  }

  async printRaw(bytes: Uint8Array): Promise<void> {
    if (!this.connectedAddress) throw new Error('Bluetooth printer not connected.');
    if (Platform.OS === 'android') {
      const { BluetoothEscposPrinter } = require('react-native-bluetooth-escpos-printer');
      const base64 = Buffer.from(bytes).toString('base64');
      await BluetoothEscposPrinter.printRawData(base64);
      return;
    }
    throw new Error('iOS Bluetooth printing requires BLE/MFi connection.');
  }
}

/**
 * 2. USB OTG Thermal Printer Adapter
 * - Android: Bridges to native Android UsbManager (`NativeModules.UsbThermalPrinter`)
 * - iOS: Clearly reports that generic USB thermal printers are unsupported without MFi SDK.
 */
class MobileUsbPrinterAdapter implements PrinterAdapter {
  readonly type = 'usb' as const;

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    if (Platform.OS === 'ios') {
      return {
        available: false,
        reason: 'Generic USB OTG thermal printers are not supported on iOS without an MFi manufacturer SDK.',
      };
    }
    const mod = NativeModules.UsbThermalPrinter;
    if (!mod) {
      return {
        available: false,
        reason: 'Android USB OTG native bridge (UsbThermalPrinter) not linked in native project.',
      };
    }
    return { available: true };
  }

  async scan(): Promise<DiscoveredPrinter[]> {
    const avail = await this.isAvailable();
    if (!avail.available) throw new Error(avail.reason);
    const devices = await NativeModules.UsbThermalPrinter.listDevices();
    return (devices || []).map((d: any) => ({
      name: d.productName || 'USB OTG Printer',
      address: `${d.vendorId}:${d.productId}`,
      type: 'usb',
      supported: true,
    }));
  }

  async connect(printer: PrinterConfig): Promise<void> {
    const avail = await this.isAvailable();
    if (!avail.available) throw new Error(avail.reason);
    await NativeModules.UsbThermalPrinter.connect(printer.address);
  }

  async disconnect(): Promise<void> {
    await NativeModules.UsbThermalPrinter?.disconnect?.();
  }

  async printRaw(bytes: Uint8Array): Promise<void> {
    const avail = await this.isAvailable();
    if (!avail.available) throw new Error(avail.reason);
    await NativeModules.UsbThermalPrinter.writeBase64(Buffer.from(bytes).toString('base64'));
  }
}

/**
 * 3. Wi-Fi / LAN ESC/POS Printer Adapter (TCP Socket Port 9100)
 * Works on both Android and iOS over local Wi-Fi without requiring internet!
 */
class MobileWifiPrinterAdapter implements PrinterAdapter {
  readonly type = 'wifi' as const;
  private host: string | null = null;
  private port = 9100;

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    return { available: true };
  }

  async scan(): Promise<DiscoveredPrinter[]> {
    // Manual IP entry is standard for LAN ESC/POS printers on port 9100
    return [];
  }

  async connect(printer: PrinterConfig): Promise<void> {
    if (!printer.address) throw new Error('Printer IP address is required.');
    this.host = printer.address;
    this.port = printer.port || 9100;

    await new Promise<void>((resolve, reject) => {
      const client = TcpSocket.createConnection({ host: this.host!, port: this.port }, () => {
        client.destroy();
        resolve();
      });
      client.setTimeout(3500);
      client.on('timeout', () => {
        client.destroy();
        reject(new Error(`Timeout connecting to Wi-Fi printer ${this.host}:${this.port}`));
      });
      client.on('error', (err: any) => {
        client.destroy();
        reject(err);
      });
    });
  }

  async disconnect(): Promise<void> {
    this.host = null;
  }

  async printRaw(bytes: Uint8Array): Promise<void> {
    if (!this.host) throw new Error('Wi-Fi printer not configured.');
    await new Promise<void>((resolve, reject) => {
      const client = TcpSocket.createConnection({ host: this.host!, port: this.port }, () => {
        client.write(Buffer.from(bytes));
        client.end();
        resolve();
      });
      client.setTimeout(4000);
      client.on('error', (err: any) => {
        client.destroy();
        reject(err);
      });
    });
  }
}

export const mobilePrinterService = new UnifiedPrinterService();
mobilePrinterService.registerAdapter(new MobileBluetoothPrinterAdapter());
mobilePrinterService.registerAdapter(new MobileUsbPrinterAdapter());
mobilePrinterService.registerAdapter(new MobileWifiPrinterAdapter());
