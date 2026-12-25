# Printer Integration Guide

All platforms use `@billing/printer-core` (`UnifiedPrinterService` + `buildEscPosReceipt`) and `@billing/billing-engine` (`formatReceiptLines` / `renderReceiptHtml`) so 58mm (32-col) and 80mm (48-col) receipts match identically across Web, Android, and iOS.

## Platform Support Matrix
| Printer Type | Web (Windows/macOS Browser) | Android (React Native) | iOS (React Native) |
|---|---|---|---|
| **Bluetooth Thermal** | Capability check only (BLE GATT) | Full scan, pair, connect, ESC/POS print | BLE GATT printers; Classic requires MFi SDK |
| **USB Thermal** | WebUSB (`navigator.usb`) + System Print | USB OTG native bridge (`UsbThermalPrinter`) | Unsupported without MFi manufacturer SDK |
| **Wi-Fi / LAN (TCP:9100)** | System Print (browsers block raw TCP) | Full raw TCP:9100 ESC/POS | Full raw TCP:9100 ESC/POS |
