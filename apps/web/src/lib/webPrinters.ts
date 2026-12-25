import {
  DiscoveredPrinter,
  PrinterAdapter,
  UnifiedPrinterService,
} from '@billing/printer-core';
import { renderReceiptHtml, ReceiptFormatInput } from '@billing/billing-engine';
import type { PrinterConfig } from '@billing/shared-types';

/**
 * WebUSB Thermal Printer Adapter (Chrome/Edge on Windows/macOS/Android).
 * Never simulates a printer; checks actual navigator.usb support and claims a real USB interface.
 */
class WebUsbPrinterAdapter implements PrinterAdapter {
  readonly type = 'usb' as const;
  private device: any = null;
  private endpointNumber: number | null = null;

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    const nav = navigator as any;
    if (!nav.usb) {
      return {
        available: false,
        reason: 'WebUSB is unavailable in this browser. Use Chrome/Edge over HTTPS/localhost or System Print.',
      };
    }
    return { available: true };
  }

  async scan(): Promise<DiscoveredPrinter[]> {
    const nav = navigator as any;
    if (!nav.usb) {
      throw new Error('WebUSB is not supported in this browser.');
    }
    const dev = await nav.usb.requestDevice({ filters: [] });
    return [
      {
        name: dev.productName || 'USB Thermal Printer',
        address: `${dev.vendorId}:${dev.productId}`,
        type: 'usb',
        supported: true,
      },
    ];
  }

  async connect(printer: PrinterConfig): Promise<void> {
    const nav = navigator as any;
    if (!nav.usb) throw new Error('WebUSB is not supported in this browser.');

    const devices: any[] = await nav.usb.getDevices();
    const [vidStr, pidStr] = printer.address.split(':');
    const target = devices.find(
      (d) => String(d.vendorId) === vidStr && String(d.productId) === pidStr
    );
    if (!target) {
      throw new Error('USB printer not paired yet. Click Scan Printers to grant USB access.');
    }

    await target.open();
    if (target.configuration === null) {
      await target.selectConfiguration(1);
    }
    const iface = target.configuration.interfaces[0];
    await target.claimInterface(iface.interfaceNumber);
    const outEp = iface.alternate.endpoints.find((ep: any) => ep.direction === 'out');
    if (!outEp) {
      throw new Error('No OUT bulk endpoint found on this USB device.');
    }
    this.device = target;
    this.endpointNumber = outEp.endpointNumber;
  }

  async disconnect(): Promise<void> {
    if (this.device) {
      await this.device.close().catch(() => undefined);
    }
    this.device = null;
    this.endpointNumber = null;
  }

  async printRaw(bytes: Uint8Array): Promise<void> {
    if (!this.device || this.endpointNumber === null) {
      throw new Error('WebUSB printer is not connected.');
    }
    await this.device.transferOut(this.endpointNumber, bytes);
  }
}

/**
 * Web Bluetooth capability adapter — browsers only support BLE GATT, not classic SPP receipt printers
 * unless the printer exposes a custom GATT writable characteristic.
 */
class WebBluetoothPrinterAdapter implements PrinterAdapter {
  readonly type = 'bluetooth' as const;

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    const nav = navigator as any;
    if (!nav.bluetooth) {
      return {
        available: false,
        reason: 'Web Bluetooth is unavailable. Use Android/iOS native app or System Print on desktop.',
      };
    }
    return {
      available: true,
      reason: 'Browser Bluetooth supports BLE GATT printers only; classic SPP printers require the Android/iOS app.',
    };
  }

  async scan(): Promise<DiscoveredPrinter[]> {
    const nav = navigator as any;
    if (!nav.bluetooth) throw new Error('Web Bluetooth is not supported in this browser.');
    const dev = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
    return [
      {
        name: dev.name || 'Bluetooth Printer',
        address: dev.id,
        type: 'bluetooth',
        supported: true,
      },
    ];
  }

  async connect(): Promise<void> {
    throw new Error('Direct ESC/POS Bluetooth SPP printing requires the native Android/iOS app or USB/System Print.');
  }

  async disconnect(): Promise<void> {}

  async printRaw(): Promise<void> {
    throw new Error('Bluetooth ESC/POS stream requires native mobile adapter.');
  }
}

/**
 * Browser Wi-Fi adapter — browsers cannot open raw TCP port 9100 sockets directly;
 * requires the native Mobile app or System Print dialog.
 */
class WebWifiPrinterAdapter implements PrinterAdapter {
  readonly type = 'wifi' as const;

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    return {
      available: false,
      reason: 'Browsers cannot open raw TCP:9100 sockets. Use System Print on Web or Wi-Fi ESC/POS in the Android/iOS app.',
    };
  }

  async scan(): Promise<DiscoveredPrinter[]> {
    return [];
  }

  async connect(): Promise<void> {
    throw new Error('Raw TCP:9100 Wi-Fi printing is supported in the React Native mobile app. On Web, use System Print.');
  }

  async disconnect(): Promise<void> {}

  async printRaw(): Promise<void> {
    throw new Error('Raw TCP:9100 Wi-Fi printing is unavailable in browser sandbox.');
  }
}

export const webPrinterService = new UnifiedPrinterService();
webPrinterService.registerAdapter(new WebUsbPrinterAdapter());
webPrinterService.registerAdapter(new WebBluetoothPrinterAdapter());
webPrinterService.registerAdapter(new WebWifiPrinterAdapter());

/**
 * Standard browser System Print dialog using the shared 58mm/80mm HTML receipt template.
 */
export function printViaSystemDialog(input: ReceiptFormatInput): void {
  const html = renderReceiptHtml(input);
  const win = window.open('', '_blank', 'width=420,height=640');
  if (!win) {
    throw new Error('Popup blocked. Please allow popups for printing.');
  }
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 250);
}
