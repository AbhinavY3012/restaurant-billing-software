import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, ScrollView, StyleSheet, ActivityIndicator, Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { calculateInvoice, formatReceiptLines } from '@billing/billing-engine';
import type { CartItemInput, PaymentMethod, Product } from '@billing/shared-types';
import { mobileSqliteStore } from '../db/sqliteStore';
import { createMobileInvoice, syncWithServer } from '../services/syncService';
import { mobilePrinterService } from '../printers/mobilePrinters';

// 1. Splash Screen
export function SplashScreen({ navigation }: any) {
  useEffect(() => {
    const boot = async () => {
      const token = await AsyncStorage.getItem('billing_access_token');
      setTimeout(() => {
        navigation.replace(token ? 'MainTabs' : 'Login');
      }, 900);
    };
    boot();
  }, [navigation]);

  return (
    <View style={styles.centerScreen}>
      <Text style={styles.brandTitle}>DineFlow POS</Text>
      <Text style={styles.subText}>Restaurant Billing • Android &amp; iOS</Text>
      <ActivityIndicator size="large" color="#059669" style={{ marginTop: 20 }} />
    </View>
  );
}

// 2. Login Screen
export function LoginScreen({ navigation }: any) {
  const [email, setEmail] = useState('owner@hotelroyal.com');
  const [password, setPassword] = useState('Admin@123');
  const [serverUrl, setServerUrl] = useState('http://10.0.2.2:4100');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${serverUrl.replace(/\/+$/, '')}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      await AsyncStorage.setItem('billing_access_token', data.accessToken);
      await AsyncStorage.setItem('billing_user', JSON.stringify(data.user));
      await AsyncStorage.setItem('billing_business', JSON.stringify(data.business));
      await syncWithServer();
      navigation.replace('MainTabs');
    } catch (err: any) {
      Alert.alert('Login Error', err.message || 'Unable to connect to POS server');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.authContainer}>
      <Text style={styles.brandTitle}>DineFlow POS</Text>
      <Text style={styles.subText}>Sign in to your business account</Text>

      <TextInput style={styles.input} value={serverUrl} onChangeText={setServerUrl} placeholder="Server URL" autoCapitalize="none" />
      <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email" keyboardType="email-address" autoCapitalize="none" />
      <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry />

      <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={loading}>
        <Text style={styles.primaryBtnText}>{loading ? 'Signing In...' : 'Login to POS'}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

// 3. Dashboard Screen
export function DashboardScreen({ navigation }: any) {
  const [todaySales, setTodaySales] = useState(0);
  const [billCount, setBillCount] = useState(0);
  const [pendingSync, setPendingSync] = useState(0);

  const loadStats = async () => {
    const [invoices, queue] = await Promise.all([
      mobileSqliteStore.getInvoices(),
      mobileSqliteStore.getPendingSync(),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const todays = invoices.filter((i) => i.createdAt.startsWith(today) && i.status === 'paid');
    setTodaySales(todays.reduce((s, i) => s + i.grandTotal, 0));
    setBillCount(todays.length);
    setPendingSync(queue.length);
  };

  useEffect(() => {
    loadStats();
  }, []);

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={styles.headerTitle}>POS Dashboard</Text>
      <View style={styles.row}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Today&apos;s Sales</Text>
          <Text style={styles.kpiValue}>₹{todaySales.toFixed(0)}</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Today&apos;s Bills</Text>
          <Text style={styles.kpiValue}>{billCount}</Text>
        </View>
      </View>

      <View style={styles.kpiCard}>
        <Text style={styles.kpiLabel}>Offline Sync Queue</Text>
        <Text style={styles.kpiValue}>{pendingSync} pending operations</Text>
      </View>

      <View style={styles.quickGrid}>
        {[
          { label: 'New Bill', screen: 'Billing' },
          { label: 'Products', screen: 'ProductManagement' },
          { label: 'Categories', screen: 'CategoryManagement' },
          { label: 'Customers', screen: 'CustomerManagement' },
          { label: 'Orders & Tables', screen: 'OrderManagement' },
          { label: 'Sales History', screen: 'SalesHistory' },
          { label: 'Reports', screen: 'Reports' },
          { label: 'Printer Settings', screen: 'PrinterSettings' },
        ].map((item) => (
          <TouchableOpacity key={item.screen} style={styles.quickCard} onPress={() => navigation.navigate(item.screen)}>
            <Text style={styles.quickCardText}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

// 4. Touch-First Mobile Billing Screen
export function BillingScreen() {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItemInput[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [tableNumber, setTableNumber] = useState('1');
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway'>('dine_in');

  useEffect(() => {
    mobileSqliteStore.getAll<Product>('products').then(setProducts);
  }, []);

  const addItem = (p: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === p.id);
      if (idx >= 0) {
        return prev.map((i, k) => (k === idx ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { productId: p.id, productName: p.name, quantity: 1, unitPrice: p.price, gstPercent: p.gstPercent }];
    });
  };

  const calc = calculateInvoice(cart, { enableRoundOff: true });

  const handleBill = async () => {
    if (cart.length === 0) return;
    const userRaw = await AsyncStorage.getItem('billing_user');
    const bizRaw = await AsyncStorage.getItem('billing_business');
    const user = userRaw ? JSON.parse(userRaw) : { id: 'local-user' };
    const business = bizRaw ? JSON.parse(bizRaw) : { id: 'local-biz', name: 'Hotel Royal', address: '', phone: '', currencySymbol: '₹' };

    const invoice = await createMobileInvoice({
      businessId: business.id,
      cashierId: user.id,
      items: cart,
      orderType,
      tableNumber: orderType === 'dine_in' ? tableNumber : null,
      paymentMethod,
    });

    const printerStatus = mobilePrinterService.getStatus();
    if (printerStatus.connected && printerStatus.printer) {
      const lines = formatReceiptLines({ business, invoice, paperWidth: printerStatus.printer.paperWidth });
      await mobilePrinterService.printReceiptLines(lines, printerStatus.printer.paperWidth).catch(() => undefined);
    }

    setCart([]);
    Alert.alert('Invoice Generated', `${invoice.invoiceNumber} • Total ₹${invoice.grandTotal}`);
  };

  const filtered = products.filter((p) => p.isActive && p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <View style={styles.page}>
      <View style={{ padding: 12, gap: 8 }}>
        <TextInput style={styles.input} value={search} onChangeText={setSearch} placeholder="Search menu items..." />
        <View style={styles.row}>
          <TouchableOpacity style={[styles.chip, orderType === 'dine_in' && styles.chipActive]} onPress={() => setOrderType('dine_in')}>
            <Text style={orderType === 'dine_in' ? styles.chipActiveText : styles.chipText}>Dine-In (T{tableNumber})</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.chip, orderType === 'takeaway' && styles.chipActive]} onPress={() => setOrderType('takeaway')}>
            <Text style={orderType === 'takeaway' ? styles.chipActiveText : styles.chipText}>Takeaway</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        numColumns={2}
        contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 150 }}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.productTile} onPress={() => addItem(item)}>
            <Text style={styles.productName}>{item.name}</Text>
            <Text style={styles.productPrice}>₹{item.price}</Text>
          </TouchableOpacity>
        )}
      />

      <View style={styles.checkoutBar}>
        <View style={styles.row}>
          {(['cash', 'upi', 'card'] as PaymentMethod[]).map((m) => (
            <TouchableOpacity key={m} style={[styles.payChip, paymentMethod === m && styles.chipActive]} onPress={() => setPaymentMethod(m)}>
              <Text style={paymentMethod === m ? styles.chipActiveText : styles.chipText}>{m.toUpperCase()}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleBill}>
          <Text style={styles.primaryBtnText}>
            Generate Bill ({cart.reduce((s, i) => s + i.quantity, 0)} items) • ₹{calc.grandTotal}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F8FAFC' },
  centerScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0F172A', padding: 24 },
  authContainer: { flexGrow: 1, justifyContent: 'center', padding: 24, backgroundColor: '#F8FAFC', gap: 12 },
  brandTitle: { fontSize: 28, fontWeight: '900', color: '#059669', textAlign: 'center' },
  subText: { fontSize: 13, color: '#64748B', textAlign: 'center', marginBottom: 12 },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  input: { backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: '#0F172A' },
  primaryBtn: { backgroundColor: '#059669', paddingVertical: 15, borderRadius: 14, alignItems: 'center' },
  primaryBtnText: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  row: { flexDirection: 'row', gap: 10 },
  kpiCard: { flex: 1, backgroundColor: '#FFF', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  kpiLabel: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  kpiValue: { fontSize: 22, fontWeight: '900', color: '#0F172A', marginTop: 4 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  quickCard: { width: '48%', backgroundColor: '#FFF', padding: 16, borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  quickCardText: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  productTile: { flex: 1, margin: 5, backgroundColor: '#FFF', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  productName: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  productPrice: { fontSize: 16, fontWeight: '900', color: '#059669', marginTop: 8 },
  chip: { flex: 1, paddingVertical: 8, borderRadius: 10, backgroundColor: '#E2E8F0', alignItems: 'center' },
  payChip: { flex: 1, paddingVertical: 6, borderRadius: 8, backgroundColor: '#E2E8F0', alignItems: 'center', marginBottom: 8 },
  chipActive: { backgroundColor: '#0F172A' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  chipActiveText: { fontSize: 12, fontWeight: '700', color: '#FFF' },
  checkoutBar: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#FFF', padding: 12, borderTopWidth: 1, borderColor: '#E2E8F0' },
});
