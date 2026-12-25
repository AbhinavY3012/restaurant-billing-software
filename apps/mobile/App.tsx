import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  SplashScreen,
  LoginScreen,
  DashboardScreen,
  BillingScreen,
} from './src/screens/CoreScreens';
import {
  ProductManagementScreen,
  CategoryManagementScreen,
  CustomerManagementScreen,
  OrderManagementScreen,
  SalesHistoryScreen,
  ReportsScreen,
  PrinterSettingsScreen,
  ProfileSettingsScreen,
} from './src/screens/ManagementScreens';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MainTabs() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: true }}>
      <Tab.Screen name="Billing" component={BillingScreen} options={{ title: 'POS Billing' }} />
      <Tab.Screen name="Dashboard" component={DashboardScreen} />
      <Tab.Screen name="SalesHistory" component={SalesHistoryScreen} options={{ title: 'History' }} />
      <Tab.Screen name="PrinterSettings" component={PrinterSettingsScreen} options={{ title: 'Printers' }} />
      <Tab.Screen name="ProfileSettings" component={ProfileSettingsScreen} options={{ title: 'Settings' }} />
    </Tab.Navigator>
  );
}

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Splash" screenOptions={{ headerShown: true }}>
        <Stack.Screen name="Splash" component={SplashScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
        <Stack.Screen name="ProductManagement" component={ProductManagementScreen} options={{ title: 'Products' }} />
        <Stack.Screen name="CategoryManagement" component={CategoryManagementScreen} options={{ title: 'Categories' }} />
        <Stack.Screen name="CustomerManagement" component={CustomerManagementScreen} options={{ title: 'Customers' }} />
        <Stack.Screen name="OrderManagement" component={OrderManagementScreen} options={{ title: 'Orders & Tables' }} />
        <Stack.Screen name="Reports" component={ReportsScreen} options={{ title: 'Reports' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
