import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { formatReceiptLines } from '@billing/billing-engine';
import type { Category, Customer, Invoice, PaperWidth, PrinterConfig, PrinterType, Product } from '@billing/shared-types';
import { mobileSqliteStore } from '../db/sqliteStore';
import { mobilePrinterService } from '../printers/mobilePrinters';
import { syncWithServer } from '../services/syncService';
import { styles } from './CoreScreens';

// 5. Product Management Screen
export function ProductManagementScreen() {
  const [products, setProducts] = useState<Product[]>([]);
  useEffect(() => {
    mobileSqliteStore.getAll<Product>('products').then(setProducts);
  }, []);

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Text style={styles.headerTitle}>Products ({products.length})</Text>
      {products.map((p) => (
        <View key={p.id} style={styles.kpiCard}>
          <Text style={styles.productName}>{p.name}</Text>
          <Text style={styles.kpiLabel}>₹{p.price} • GST {p.gstPercent}% • Stock {p.stock}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

// 6. Category Management Screen
export function CategoryManagementScreen() {
  const [categories, setCategories] = useState<Category[]>([]);
  useEffect(() => {
    mobileSqliteStore.getAll<Category>('categories').then(setCategories);
  }, []);

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Text style={styles.headerTitle}>Categories ({categories.length})</Text>
      {categories.map((c) => (
        <View key={c.id} style={styles.kpiCard}>
          <Text style={styles.productName}>{c.name}</Text>
          <Text style={styles.kpiLabel}>{c.isActive ? 'Active' : 'Inactive'}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

// 7. Customer Management Screen
export function CustomerManagementScreen() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  useEffect(() => {
    mobileSqliteStore.getAll<Customer>('customers').then(setCustomers);
  }, []);

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Text style={styles.headerTitle}>Customers ({customers.length})</Text>
      {customers.map((c) => (
        <View key={c.id} style={styles.kpiCard}>
          <Text style={styles.productName}>{c.name} ({c.mobile})</Text>
          <Text style={styles.kpiLabel}>Visits: {c.visitCount} • Total Spent: ₹{c.totalSpent}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

// 8. Order Management Screen
export function OrderManagementScreen() {
  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Text style={styles.headerTitle}>Dine-In Tables &amp; Orders</Text>
      <Text style={styles.kpiLabel}>Live table and kitchen order status synced via WebSocket.</Text>
    </ScrollView>
  );
}

// 9. Sales History Screen
export function SalesHistoryScreen() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  useEffect(() => {
    mobileSqliteStore.getInvoices().then(setInvoices);
  }, []);

  const reprint = async (invoice: Invoice) => {
    const bizRaw = await AsyncStorage.getItem('billing_business');
    const business = bizRaw ? JSON.parse(bizRaw) : { name: 'Hotel Royal', address: '', phone: '', currencySymbol: '₹' };
    const status = mobilePrinterService.getStatus();
    if (!status.connected || !status.printer) {
      Alert.alert('Printer Required', 'Please connect a thermal printer in Printer Settings first.');
      return;
    }
    const lines = formatReceiptLines({ business, invoice, paperWidth: status.printer.paperWidth });
    await mobilePrinterService.printReceiptLines(lines, status.printer.paperWidth);
    Alert.alert('Printed', `Reprinted ${invoice.invoiceNumber}`);
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Text style={styles.headerTitle}>Sales History ({invoices.length})</Text>
      {invoices.map((inv) => (
        <View key={inv.id} style={styles.kpiCard}>
          <Text style={styles.productName}>{inv.invoiceNumber} — ₹{inv.grandTotal}</Text>
          <Text style={styles.kpiLabel}>{new Date(inv.createdAt).toLocaleString()} • Sync: {inv.syncStatus}</Text>
          <TouchableOpacity style={[styles.chip, { marginTop: 8 }]} onPress={() => reprint(inv)}>
            <Text style={styles.chipText}>Reprint Receipt</Text>
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );
}

// 10. Reports Screen
export function ReportsScreen() {
  const [total, setTotal] = useState(0);
  const [count, setCount] = useState(0);

  useEffect(() => {
    mobileSqliteStore.getInvoices().then((all) => {
      const paid = all.filter((i) => i.status === 'paid');
      setCount(paid.length);
      setTotal(paid.reduce((s, i) => s + i.grandTotal, 0));
    });
  }, []);

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={styles.headerTitle}>Sales &amp; GST Reports</Text>
      <View style={styles.kpiCard}>
        <Text style={styles.kpiLabel}>Total Local + Synced Revenue</Text>
        <Text style={styles.kpiValue}>₹{total.toFixed(2)} ({count} bills)</Text>
      </View>
    </ScrollView>
  );
}

// 11. Printer Settings Screen (Bluetooth / USB / Wi-Fi, 58mm/80mm, Test Print, Auto Print)
export function PrinterSettingsScreen() {
  const [type, setType] = useState<PrinterType>('bluetooth');
  const [name, setName] = useState('Thermal Printer');
  const [address, setAddress] = useState('');
  const [port, setPort] = useState('9100');
  const [paperWidth, setPaperWidth] = useState<PaperWidth>(80);
  const [autoPrint, setAutoPrint] = useState(true);
  const [savedPrinters, setSavedPrinters] = useState<PrinterConfig[]>([]);

  useEffect(() => {
    mobileSqliteStore.getAll<PrinterConfig>('printers').then(setSavedPrinters);
  }, []);

  const handleScan = async () => {
    try {
      const avail = await mobilePrinterService.getAvailability(type);
      if (!avail.available) {
        Alert.alert('Printer Unavailable', avail.reason || 'Not supported on this device.');
        return;
      }
      const list = await mobilePrinterService.scanPrinters(type);
      if (list.length === 0) {
        Alert.alert('Scan Complete', type === 'wifi' ? 'Enter printer IP address manually.' : 'No printers found.');
        return;
      }
      setName(list[0].name);
      setAddress(list[0].address);
      Alert.alert('Printer Found', `${list[0].name} (${list[0].address})`);
    } catch (err: any) {
      Alert.alert('Scan Error', err.message);
    }
  };

  const handleSaveAndConnect = async () => {
    const config: PrinterConfig = {
      id: `prn-${Date.now()}`,
      businessId: 'local',
      name,
      type,
      address,
      port: type === 'wifi' ? Number(port) : undefined,
      paperWidth,
      isDefault: true,
      autoPrint,
      platform: 'android',
      createdAt: new Date().toISOString(),
    };
    await mobileSqliteStore.saveAll('printers', [...savedPrinters, config]);
    setSavedPrinters((prev) => [...prev, config]);
    try {
      await mobilePrinterService.connectPrinter(config);
      Alert.alert('Connected', `Connected to ${name}`);
    } catch (err: any) {
      Alert.alert('Saved (Connection Failed)', err.message);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={styles.headerTitle}>Printer Settings</Text>
      <View style={styles.row}>
        {(['bluetooth', 'usb', 'wifi'] as PrinterType[]).map((t) => (
          <TouchableOpacity key={t} style={[styles.chip, type === t && styles.chipActive]} onPress={() => setType(t)}>
            <Text style={type === t ? styles.chipActiveText : styles.chipText}>{t.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Printer Name" />
      <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder={type === 'wifi' ? 'IP Address (192.168.1.50)' : 'MAC / Device ID'} />
      {type === 'wifi' && <TextInput style={styles.input} value={port} onChangeText={setPort} placeholder="Port (9100)" keyboardType="numeric" />}

      <View style={styles.row}>
        {([58, 80] as PaperWidth[]).map((w) => (
          <TouchableOpacity key={w} style={[styles.chip, paperWidth === w && styles.chipActive]} onPress={() => setPaperWidth(w)}>
            <Text style={paperWidth === w ? styles.chipActiveText : styles.chipText}>{w}mm Paper</Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity style={[styles.chip, { paddingVertical: 12 }]} onPress={handleScan}>
        <Text style={styles.chipText}>Scan Printers</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveAndConnect}>
        <Text style={styles.primaryBtnText}>Connect &amp; Save Printer</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.chip, { paddingVertical: 12 }]}
        onPress={() => mobilePrinterService.testPrint('Hotel Royal POS', paperWidth).catch((e) => Alert.alert('Test Print Failed', e.message))}
      >
        <Text style={styles.chipText}>Test Print ({paperWidth}mm)</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

// 12. Profile & Settings Screen
export function ProfileSettingsScreen({ navigation }: any) {
  const handleLogout = async () => {
    await AsyncStorage.removeItem('billing_access_token');
    navigation.replace('Login');
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={styles.headerTitle}>Profile &amp; Sync Settings</Text>
      <TouchableOpacity style={[styles.chip, { paddingVertical: 14 }]} onPress={() => syncWithServer().then(() => Alert.alert('Synced', 'Latest catalog & invoices synced!'))}>
        <Text style={styles.chipText}>Sync Now</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#E11D48' }]} onPress={handleLogout}>
        <Text style={styles.primaryBtnText}>Logout</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
