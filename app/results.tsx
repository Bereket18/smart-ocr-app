import { AISummaryCard } from "@/components/AISummaryCard";
import { BottomSheet } from "@/components/BottomSheet";
import { MRZCard } from "@/components/MRZCard";
import { TextEditor } from "@/components/TextEditor";
import { Theme } from "@/constants/colors";
import { FontSize, Radius, Spacing } from "@/constants/typography";
import { parseTd3 } from "@/domains/documents/processors/mrzParser";
import { isSensitiveScan, isSensitiveText } from "@/domains/scans/privacy";
import { useAI } from "@/hooks/useAI";
import { useExport } from "@/hooks/useExport";
import { useFirebase } from "@/hooks/useFirebase";
import { useOCR } from "@/hooks/useOCR";
import { useTheme } from "@/hooks/useTheme";
import { LANGUAGES, useTranslation } from "@/hooks/useTranslation";
import { useScanStore } from "@/store/scanStore";
import { Scan } from "@/types/index";
import { generateId } from "@/utils/formatters";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export default function ResultsScreen() {
  const { imageUri } = useLocalSearchParams<{ imageUri?: string }>();
  const activeScan = useScanStore((state) => state.activeScan);
  const addScan = useScanStore((state) => state.addScan);
  const { status, text, language, error, processImage, reset } = useOCR();
  const { saveScan, isUploading, uploadProgress } = useFirebase();
  const { exportAsTXT, exportAsPDF, shareText, isExporting } = useExport();
  const {
    summary,
    isLoading: aiLoading,
    error: aiError,
    summarize,
    clearSummary,
  } = useAI();
  const savedText = useRef("");
  const [showExport, setShowExport] = useState(false);

  const {
    translation,
    isLoading: translateLoading,
    error: translateError,
    translate,
    clearTranslation,
  } = useTranslation();

  const [showLanguages, setShowLanguages] = useState(false);
  const Theme = useTheme();

  const displayText =
    status === "success" ? text : (activeScan?.editedText ?? "");
  // Derived locally on every OCR result; nothing is sent anywhere to parse it.
  const mrz = useMemo(() => parseTd3(displayText), [displayText]);
  // Passport/ID text is blocked from AI and translation (never sent to Groq/Google).
  const sensitive = useMemo(() => isSensitiveText(displayText), [displayText]);

  function explainSensitiveBlock() {
    Alert.alert(
      "Blocked for privacy",
      "This looks like a passport or ID. Its text is not sent to AI or translation services.",
      [{ text: "OK" }],
    );
  }

  const aiErrorText =
    aiError === "SENSITIVE_BLOCKED"
      ? "Blocked: passport/ID text is not sent to AI."
      : aiError;

  const translateErrorText =
    translateError === "SENSITIVE_BLOCKED"
      ? "Blocked: passport/ID text is not sent to translation."
      : translateError;

  useEffect(() => {
    if (imageUri) {
      processImage(imageUri);
    } else if (activeScan) {
      reset();
    }
  }, [imageUri, activeScan, processImage, reset]);

  function getCurrentText(): string {
    return savedText.current || text || activeScan?.editedText || "";
  }

  async function uploadSensitive(scan: Scan) {
    try {
      await saveScan(scan, { allowSensitiveImageUpload: true });
      Alert.alert("Uploaded", "Passport image and details were uploaded.", [
        { text: "OK", onPress: () => router.push("/history") },
      ]);
    } catch {
      Alert.alert(
        "Upload failed",
        "The copy on this device is unchanged. Check your connection and try again.",
      );
    }
  }

  async function handleSave() {
    const currentText = getCurrentText();
    if (!currentText.trim()) return;

    const newScan: Scan = {
      id: activeScan?.id ?? generateId(),
      imageUri: imageUri ?? activeScan?.imageUri ?? "",
      imageUrl: activeScan?.imageUrl ?? "",
      extractedText: text || activeScan?.extractedText || "",
      editedText: currentText,
      language: language || activeScan?.language || "und",
      summary: null,
      translation: null,
      createdAt: activeScan?.createdAt ?? new Date().toISOString(),
      pageCount: 1,
      tags: [],
      folderId: null,
      synced: false,
    };

    // Passport/ID scans are never uploaded without explicit per-save consent.
    if (isSensitiveScan(newScan)) {
      addScan(newScan);
      Alert.alert(
        "Passport detected",
        "Nothing has been uploaded. Passport and ID data stays in this app unless you upload it. Upload the image and extracted details to your account?",
        [
          {
            text: "Not now",
            style: "cancel",
            onPress: () => router.push("/history"),
          },
          {
            text: "Upload",
            onPress: () => {
              void uploadSensitive(newScan);
            },
          },
        ],
      );
      return;
    }

    try {
      await saveScan(newScan);
      Alert.alert("Saved", "Scan saved to history", [
        { text: "OK", onPress: () => router.push("/history") },
      ]);
    } catch {
      Alert.alert(
        "Save failed",
        "Nothing was uploaded. Your scan is still on this screen; check your connection and try again.",
      );
    }
  }

  const exportOptions = [
    {
      icon: "📄",
      label: "Export as TXT",
      description: "Plain text file you can open anywhere",
      onPress: () => exportAsTXT(getCurrentText()),
    },
    {
      icon: "📋",
      label: "Export as PDF",
      description: "Formatted PDF document",
      onPress: () => exportAsPDF(getCurrentText()),
    },
    {
      icon: "📤",
      label: "Share Text",
      description: "Share via any app on your phone",
      onPress: () => shareText(getCurrentText()),
    },
  ];

  const hasContent = status === "success" || !!activeScan;

  function renderContent() {
    if (status === "processing") {
      return (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingVertical: Spacing.xl4,
          }}
        >
          <ActivityIndicator size="large" color={Theme.accent} />
          <Text
            style={{
              marginTop: Spacing.lg,
              fontSize: FontSize.body,
              color: Theme.textSecondary,
            }}
          >
            Extracting text...
          </Text>
        </View>
      );
    }

    if (status === "error") {
      return (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingVertical: Spacing.xl4,
          }}
        >
          <Text style={{ fontSize: 48, marginBottom: Spacing.lg }}>⚠️</Text>
          <Text
            style={{
              fontSize: FontSize.h2,
              fontWeight: "bold",
              color: Theme.textPrimary,
              marginBottom: Spacing.sm,
            }}
          >
            {error === "NO_TEXT_DETECTED"
              ? "No text found"
              : error === "NO_INTERNET_CONNECTION"
                ? "No internet connection"
                : error === "PROXY_NOT_CONFIGURED"
                  ? "Server not configured"
                  : error === "NOT_AUTHENTICATED"
                    ? "Sign-in required"
                    : error === "ML_KIT_UNAVAILABLE"
                      ? "On-device OCR unavailable"
                      : "Something went wrong"}
          </Text>
          <Text
            style={{
              fontSize: FontSize.body,
              color: Theme.textSecondary,
              textAlign: "center",
              marginBottom: Spacing.xl,
            }}
          >
            {error === "NO_TEXT_DETECTED"
              ? "Try a clearer photo with better lighting"
              : error === "NO_INTERNET_CONNECTION"
                ? "Connect to the internet to scan."
                : error === "PROXY_NOT_CONFIGURED"
                  ? "This build needs EXPO_PUBLIC_API_BASE_URL pointing at the API proxy."
                  : error === "NOT_AUTHENTICATED"
                    ? "Sign in again so the API proxy can verify your account."
                    : error === "ML_KIT_UNAVAILABLE"
                      ? "This build has no on-device reader. Rebuild with the ML Kit module, or set EXPO_PUBLIC_OCR_PROVIDER=vision."
                      : "Please try again"}
          </Text>
          <TouchableOpacity
            style={{
              backgroundColor: Theme.accent,
              borderRadius: Radius.button,
              paddingHorizontal: Spacing.xl2,
              paddingVertical: Spacing.md,
            }}
            onPress={() => router.back()}
          >
            <Text
              style={{
                color: Theme.background,
                fontSize: FontSize.body,
                fontWeight: "bold",
              }}
            >
              Try Again
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <TextEditor
        initialText={displayText}
        onTextChange={(t) => {
          savedText.current = t;
        }}
      />
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Theme.background }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={90}
    >
      {/* ── Header ── */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: Spacing.lg,
          paddingVertical: Spacing.md,
          borderBottomWidth: 1,
          borderBottomColor: Theme.border,
        }}
      >
        {/* Left — Language Badge */}
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {(language || activeScan?.language) && (
            <View
              style={{
                backgroundColor: Theme.accent,
                borderRadius: Radius.badge,
                paddingHorizontal: Spacing.sm,
                paddingVertical: 2,
              }}
            >
              <Text
                style={{
                  color: Theme.background,
                  fontSize: FontSize.badge,
                  fontWeight: "bold",
                }}
              >
                {(language || activeScan?.language || "und").toUpperCase()}
              </Text>
            </View>
          )}
        </View>

        {/* Right — Action Buttons */}
        {hasContent && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: Spacing.sm,
            }}
          >
            <TouchableOpacity
              style={{
                backgroundColor: "#2D1B4E",
                borderRadius: Radius.button,
                paddingHorizontal: Spacing.md,
                paddingVertical: Spacing.sm,
                borderWidth: 1,
                borderColor: Theme.aiPurple,
              }}
              onPress={() =>
                sensitive ? explainSensitiveBlock() : summarize(getCurrentText())
              }
              disabled={aiLoading}
            >
              <Text
                style={{
                  color: Theme.aiPurple,
                  fontSize: FontSize.body,
                  fontWeight: "600",
                }}
              >
                ✨ AI
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={{
                backgroundColor: Theme.surface,
                borderRadius: Radius.button,
                paddingHorizontal: Spacing.md,
                paddingVertical: Spacing.sm,
                borderWidth: 1,
                borderColor: Theme.border,
              }}
              onPress={() =>
                sensitive ? explainSensitiveBlock() : setShowLanguages(true)
              }
              disabled={translateLoading}
            >
              <Text style={styles.iconButtonText}>
                {translateLoading ? "..." : "🌐"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={{
                backgroundColor: Theme.surface,
                borderRadius: Radius.button,
                paddingHorizontal: Spacing.md,
                paddingVertical: Spacing.sm,
                borderWidth: 1,
                borderColor: Theme.border,
              }}
              onPress={() => setShowExport(true)}
              disabled={isExporting}
            >
              <Text style={styles.iconButtonText}>
                {isExporting ? "..." : "📤"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                {
                  backgroundColor: Theme.accent,
                  borderRadius: Radius.button,
                  paddingHorizontal: Spacing.lg,
                  paddingVertical: Spacing.sm,
                },
                isUploading && styles.saveButtonDisabled,
              ]}
              onPress={handleSave}
              disabled={isUploading}
            >
              <Text style={styles.saveButtonText}>
                {isUploading
                  ? `${Math.round(uploadProgress * 100)}%`
                  : "💾 Save"}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* ── Content ── */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: Spacing.lg, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        <AISummaryCard
          summary={summary}
          isLoading={aiLoading}
          error={aiErrorText}
          onDismiss={clearSummary}
        />

        {(translation || translateLoading || translateError) && (
          <View
            style={{
              backgroundColor: Theme.surface,
              borderRadius: Radius.card,
              padding: Spacing.lg,
              marginBottom: Spacing.md,
              borderWidth: 1,
              borderColor: Theme.accent,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: Spacing.md,
              }}
            >
              <Text
                style={{
                  fontSize: FontSize.h2,
                  fontWeight: "bold",
                  color: Theme.accent,
                }}
              >
                🌐 Translation
              </Text>
              <TouchableOpacity onPress={clearTranslation}>
                <Text
                  style={{
                    color: Theme.textSecondary,
                    fontSize: 16,
                    fontWeight: "bold",
                  }}
                >
                  ✕
                </Text>
              </TouchableOpacity>
            </View>
            {translateLoading && (
              <ActivityIndicator color={Theme.accent} size="small" />
            )}
            {translateErrorText && (
              <Text style={{ fontSize: FontSize.body, color: Theme.error }}>
                ⚠️ {translateErrorText}
              </Text>
            )}
            {translation && (
              <Text
                style={{
                  fontSize: FontSize.body,
                  color: Theme.textPrimary,
                  lineHeight: 24,
                }}
              >
                {translation}
              </Text>
            )}
          </View>
        )}
        {mrz?.valid && <MRZCard result={mrz} />}
        {renderContent()}
      </ScrollView>

      {/* ── Export Sheet ── */}
      <BottomSheet
        visible={showExport}
        onClose={() => setShowExport(false)}
        options={exportOptions}
      />
      <BottomSheet
        visible={showLanguages}
        onClose={() => setShowLanguages(false)}
        options={LANGUAGES.map((lang) => ({
          icon: "🌐",
          label: lang.label,
          description: `Translate to ${lang.label}`,
          onPress: () =>
            sensitive
              ? explainSensitiveBlock()
              : translate(getCurrentText(), lang.code),
        }))}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Theme.border,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  badge: {
    backgroundColor: Theme.accent,
    borderRadius: Radius.badge,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
  badgeText: {
    color: Theme.background,
    fontSize: FontSize.badge,
    fontWeight: "bold",
  },
  aiButton: {
    backgroundColor: "#2D1B4E",
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderColor: Theme.aiPurple,
  },
  aiButtonText: {
    color: Theme.aiPurple,
    fontSize: FontSize.body,
    fontWeight: "600",
  },
  iconButton: {
    backgroundColor: Theme.surface,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  iconButtonText: {
    fontSize: 18,
  },
  saveButton: {
    backgroundColor: Theme.accent,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  saveButtonDisabled: {
    backgroundColor: Theme.border,
  },
  saveButtonText: {
    color: Theme.background,
    fontSize: FontSize.body,
    fontWeight: "bold",
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: Spacing.lg,
    flexGrow: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.xl4,
  },
  processingText: {
    marginTop: Spacing.lg,
    fontSize: FontSize.body,
    color: Theme.textSecondary,
  },
  errorIcon: {
    fontSize: 48,
    marginBottom: Spacing.lg,
  },
  errorTitle: {
    fontSize: FontSize.h2,
    fontWeight: "bold",
    color: Theme.textPrimary,
    marginBottom: Spacing.sm,
  },
  errorSubtitle: {
    fontSize: FontSize.body,
    color: Theme.textSecondary,
    textAlign: "center",
    marginBottom: Spacing.xl,
  },
  retryButton: {
    backgroundColor: Theme.accent,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.xl2,
    paddingVertical: Spacing.md,
  },
  retryText: {
    color: Theme.background,
    fontSize: FontSize.body,
    fontWeight: "bold",
  },
  translationCard: {
    backgroundColor: Theme.surface,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Theme.accent,
  },
  translationHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  translationTitle: {
    fontSize: FontSize.h2,
    fontWeight: "bold",
    color: Theme.accent,
  },
  dismissText: {
    color: Theme.textSecondary,
    fontSize: 16,
    fontWeight: "bold",
  },
  translationText: {
    fontSize: FontSize.body,
    color: Theme.textPrimary,
    lineHeight: 24,
  },
  translateError: {
    fontSize: FontSize.body,
    color: Theme.error,
  },
});
