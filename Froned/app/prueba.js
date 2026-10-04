import { useEffect, useMemo, useRef, useState } from "react";
import * as Location from "expo-location";
import { StyleSheet, Text, View } from "react-native";
import { AppButton } from "../src/components/AppButton";
import { LiveLocationMap } from "../src/components/LiveLocationMap";
import { Screen } from "../src/components/Screen";
import { useAuth, useRequireAuth } from "../src/hooks/useAuth";
import { createLocationSocket } from "../src/services/locationSocket";
import { radius, shadows, spacing } from "../src/theme";

const antofagastaRegion = {
  latitude: -23.65094,
  longitude: -70.39752,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

function toCoordinate(location) {
  if (!location) {
    return null;
  }

  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  return { latitude, longitude };
}

export default function Prueba() {
  useRequireAuth();

  const { appTheme, token, user } = useAuth();
  const themeColors = appTheme.colors;
  const socketRef = useRef(null);
  const mapRef = useRef(null);
  const latestDeviceLocationRef = useRef(null);
  const subscribedRef = useRef(false);

  const [store, setStore] = useState(null);
  const [deliveryLocation, setDeliveryLocation] = useState(null);
  const [receivedUpdates, setReceivedUpdates] = useState(0);
  const [status, setStatus] = useState("Conectando con el backend");

  const storeCoordinate = useMemo(() => toCoordinate(store), [store]);
  
  
  const deliveryCoordinate = useMemo(
    () => toCoordinate(deliveryLocation),
    [deliveryLocation],
  );

  const routeToStore = useMemo(
    () =>
      storeCoordinate && deliveryCoordinate
        ? [storeCoordinate, deliveryCoordinate]
        : [],
    [deliveryCoordinate, storeCoordinate],
  );

  useEffect(() => {
    if (!token && !user?.id) {
      return undefined;
    }

    const socket = createLocationSocket({ token, userId: user?.id });
    socketRef.current = socket;

    socket.on("connect", () => {
      setStatus("Socket conectado; solicitando suscripcion");
      socket.emit("delivery:subscribe");
    });

    socket.on("delivery:subscribed", (initialState) => {
      subscribedRef.current = true;
      setStore(initialState.store);
      setStatus("Suscripcion activa; enviando ubicacion del delivery");

      if (initialState.deliveryLocation) {
        setDeliveryLocation(initialState.deliveryLocation);
      }

      // Si el GPS respondio antes que el socket, se publica ahora.
      if (latestDeviceLocationRef.current) {
        socket.emit(
          "delivery:location:update",
          latestDeviceLocationRef.current,
        );
      }
    });

    socket.on("delivery:location:updated", (location) => {
      setDeliveryLocation(location);
      setReceivedUpdates((current) => current + 1);
      setStatus("Ubicacion recibida desde la suscripcion Socket.IO");
    });

    socket.on("delivery:error", (error) => {
      setStatus(error?.message || "Error en la simulacion");
    });

    socket.on("connect_error", (error) => {
      setStatus(error?.message || "No se pudo conectar con el backend");
    });

    socket.connect();

    return () => {
      subscribedRef.current = false;
      socket.emit("delivery:unsubscribe");
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, user?.id]);

  useEffect(() => {
    let locationSubscription;
    let mounted = true;

    async function startLocationWatcher() {
      const permission = await Location.requestForegroundPermissionsAsync();

      if (!mounted) {
        return;
      }

      if (permission.status !== "granted") {
        setStatus("Permiso de ubicacion denegado");
        return;
      }

      locationSubscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 3000,
          distanceInterval: 5,
        },
        (position) => {
          const locationPayload = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
            timestamp: new Date(position.timestamp).toISOString(),
          };

          latestDeviceLocationRef.current = locationPayload;

          // Solo se publica despues de que el backend confirma la suscripcion.
          if (subscribedRef.current) {
            socketRef.current?.emit(
              "delivery:location:update",
              locationPayload,
            );
          }
        },
      );
    }

    startLocationWatcher().catch((error) => {
      if (mounted) {
        setStatus(error?.message || "No se pudo obtener la ubicacion");
      }
    });

    return () => {
      mounted = false;
      locationSubscription?.remove();
    };
  }, []);

  useEffect(() => {
    if (!storeCoordinate || !deliveryCoordinate) {
      return;
    }

    mapRef.current?.fitToCoordinates?.(
      [storeCoordinate, deliveryCoordinate],
      {
        animated: true,
        edgePadding: { top: 70, right: 70, bottom: 70, left: 70 },
      },
    );
  }, [deliveryCoordinate, storeCoordinate]);

  const centerMap = () => {
    if (!storeCoordinate || !deliveryCoordinate) {
      return;
    }

    mapRef.current?.fitToCoordinates?.(
      [storeCoordinate, deliveryCoordinate],
      {
        animated: true,
        edgePadding: { top: 70, right: 70, bottom: 70, left: 70 },
      },
    );
  };

  return (
    <Screen scroll={false} contentStyle={styles.screen}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: themeColors.surface,
            borderColor: themeColors.border,
          },
        ]}
      >
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: themeColors.text }]}>
            Simulacion de delivery
          </Text>
          <Text style={[styles.subtitle, { color: themeColors.textMuted }]}>
            {status}
          </Text>
          <Text style={[styles.storeName, { color: themeColors.text }]}>
            Tienda: {store?.name || "Esperando datos del backend"}
          </Text>
          <Text style={[styles.subtitle, { color: themeColors.textMuted }]}>
            Direccion: {store?.address || "-"}
          </Text>
          <Text style={[styles.eventText, { color: themeColors.textMuted }]}>
            delivery:subscribe → delivery:subscribed →
            delivery:location:updated ({receivedUpdates})
          </Text>
        </View>

        <AppButton
          title="Ver tienda y delivery"
          onPress={centerMap}
          disabled={!storeCoordinate || !deliveryCoordinate}
          variant="secondary"
        />
      </View>

      <LiveLocationMap
        mapRef={mapRef}
        style={styles.map}
        initialRegion={antofagastaRegion}
        myCoordinate={deliveryCoordinate}
        myLabel="Delivery"
        myMarkerEmoji="🧍"
        myTitle={`Delivery: ${user?.name || "usuario actual"}`}
        trackedCoordinate={storeCoordinate}
        trackedDescription={store?.address || "Direccion de la tienda"}
        trackedLabel="T"
        trackedTitle={store?.name || "Tienda"}
        routeToMe={routeToStore}
        targetUserId="Tienda"
        themeColors={themeColors}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    maxWidth: "100%",
    padding: 0,
  },
  header: {
    borderBottomWidth: 1,
    gap: spacing.md,
    padding: spacing.lg,
    ...shadows.card,
  },
  headerText: {
    gap: spacing.xs,
  },
  title: {
    fontSize: 22,
    fontWeight: "900",
  },
  storeName: {
    fontSize: 15,
    fontWeight: "800",
    marginTop: spacing.xs,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  eventText: {
    fontFamily: "monospace",
    fontSize: 12,
    lineHeight: 18,
    marginTop: spacing.xs,
  },
  map: {
    flex: 1,
    borderRadius: radius.sm,
  },
});