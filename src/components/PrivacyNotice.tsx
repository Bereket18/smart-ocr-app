import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";

import { FontSize, Radius, Spacing } from "@/constants/typography";
import {
  PRIVACY_NOTICE_KEY,
  shouldShowNotice,
} from "@/domains/scans/privacyNotice";
import { useTheme } from "@/hooks/useTheme";

const POINTS = [
  "Photos are sent to Google Vision to extract text. That happens before you decide anything, so don't scan a passport or ID unless you accept that.",
  "Passport and ID results are parsed on this device. Their fields and image stay here and are uploaded only if you tap Upload.",
  "AI summary and translation send text to Groq and Google. They are blocked for passport/ID documents.",
  "Nothing is uploaded to your account without your action.",
];

/** One-time, first-run disclosure shown before the user scans anything. */
export function PrivacyNotice() {
  const theme = useTheme();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(PRIVACY_NOTICE_KEY)
      .then((stored) => {
        if (active) setVisible(shouldShowNotice(stored));
      })
      .catch(() => {
        if (active) setVisible(true);
      });
    return () => {
      active = false;
    };
  }, []);

  async function accept() {
    setVisible(false);
    try {
      await AsyncStorage.setItem(PRIVACY_NOTICE_KEY, "seen");
    } catch {
      // Non-fatal: the notice simply reappears next launch.
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={accept}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.6)",
          alignItems: "center",
          justifyContent: "center",
          padding: Spacing.lg,
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 520,
            backgroundColor: theme.surface,
            borderRadius: Radius.card,
            padding: Spacing.xl2,
            borderWidth: 1,
            borderColor: theme.border,
          }}
        >
          <Text
            style={{
              fontSize: FontSize.h2,
              fontWeight: "bold",
              color: theme.textPrimary,
              marginBottom: Spacing.md,
            }}
          >
            🔒 How Smart OCR handles your documents
          </Text>

          <ScrollView style={{ maxHeight: 380 }}>
            {POINTS.map((point) => (
              <Text
                key={point}
                style={{
                  fontSize: FontSize.body,
                  color: theme.textSecondary,
                  lineHeight: 21,
                  marginBottom: Spacing.md,
                }}
              >
                • {point}
              </Text>
            ))}
          </ScrollView>

          <TouchableOpacity
            onPress={accept}
            style={{
              marginTop: Spacing.lg,
              backgroundColor: theme.accent,
              borderRadius: Radius.button,
              paddingVertical: Spacing.md,
              alignItems: "center",
            }}
          >
            <Text
              style={{
                color: theme.background,
                fontSize: FontSize.body,
                fontWeight: "bold",
              }}
            >
              I understand
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
