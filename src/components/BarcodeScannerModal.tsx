import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Modal,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { FontSize, Radius, Spacing } from "@/constants/typography";
import { useTheme } from "@/hooks/useTheme";

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Receives the decoded barcode payload (BCBP or QR). */
  onScanned: (data: string) => void;
}

/**
 * Camera modal for boarding-pass barcodes. Uses expo-camera's built-in
 * scanner (PDF417 + QR); no cloud call, no extra native module.
 */
export function BarcodeScannerModal({ visible, onClose, onScanned }: Props) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);

  useEffect(() => {
    if (visible) handled.current = false;
  }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {!permission ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator color={theme.accent} />
          </View>
        ) : !permission.granted ? (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: Spacing.xl2,
            }}
          >
            <Text
              style={{
                color: "#fff",
                fontSize: FontSize.body,
                textAlign: "center",
                marginBottom: Spacing.lg,
              }}
            >
              Camera access is needed to scan the boarding pass barcode.
            </Text>
            <TouchableOpacity
              onPress={requestPermission}
              style={{
                backgroundColor: theme.accent,
                borderRadius: Radius.button,
                paddingHorizontal: Spacing.xl2,
                paddingVertical: Spacing.md,
              }}
            >
              <Text
                style={{
                  color: theme.background,
                  fontSize: FontSize.body,
                  fontWeight: "bold",
                }}
              >
                Allow camera
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["pdf417", "qr"] }}
            onBarcodeScanned={({ data }) => {
              if (handled.current || !data) return;
              handled.current = true;
              onScanned(data);
            }}
          />
        )}

        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            paddingTop: Spacing.xl4,
            paddingHorizontal: Spacing.lg,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={{ color: "#fff", fontSize: FontSize.h2, fontWeight: "bold" }}
          >
            Scan boarding pass
          </Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={{ color: "#fff", fontSize: FontSize.body, fontWeight: "bold" }}>
              Close
            </Text>
          </TouchableOpacity>
        </View>

        {permission?.granted && (
          <Text
            style={{
              position: "absolute",
              bottom: Spacing.xl4,
              left: 0,
              right: 0,
              textAlign: "center",
              color: "#fff",
              fontSize: FontSize.body,
            }}
          >
            Point at the barcode on the boarding pass
          </Text>
        )}
      </View>
    </Modal>
  );
}