import { useMemo, useState } from "react";
import {
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  type TextStyle,
} from "react-native";

import { BarcodeScannerModal } from "@/components/BarcodeScannerModal";
import { VerificationCard } from "@/components/VerificationCard";
import { FontSize, Radius, Spacing } from "@/constants/typography";
import { parseTd3 } from "@/domains/documents/processors/mrzParser";
import { verifyTravelDocuments } from "@/domains/verification/travelCheck";
import { parseTravelDateInput } from "@/domains/verification/travelDateInput";
import { useTheme } from "@/hooks/useTheme";
import { useScanStore } from "@/store/scanStore";

const MONO = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "monospace",
});

export default function AirportScreen() {
  const theme = useTheme();
  const scans = useScanStore((state) => state.scans);

  const [passportText, setPassportText] = useState("");
  const [boardingPass, setBoardingPass] = useState("");
  const [travelDateText, setTravelDateText] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);

  const latestPassport = useMemo(() => {
    const withMrz = scans.filter(
      (scan) => parseTd3(scan.editedText) || parseTd3(scan.extractedText),
    );
    return (
      [...withMrz].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )[0] ?? null
    );
  }, [scans]);

  const travelDate = parseTravelDateInput(travelDateText);
  const travelDateIso = travelDate.ok ? travelDate.value : null;

  const result = useMemo(() => {
    if (!passportText.trim() && !boardingPass.trim()) return null;
    return verifyTravelDocuments({
      passportText,
      boardingPassPayload: boardingPass,
      travelDate: travelDateIso,
    });
  }, [passportText, boardingPass, travelDateIso]);

  function useLatestPassport() {
    if (!latestPassport) return;
    setPassportText(
      parseTd3(latestPassport.editedText)
        ? latestPassport.editedText
        : latestPassport.extractedText,
    );
  }

  const inputStyle: TextStyle = {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: Radius.input,
    padding: Spacing.md,
    color: theme.textPrimary,
    fontSize: FontSize.body,
  };

  const labelStyle: TextStyle = {
    marginTop: Spacing.lg,
    marginBottom: Spacing.xs,
    fontSize: FontSize.body,
    fontWeight: "600",
    color: theme.textSecondary,
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ padding: Spacing.lg, paddingBottom: Spacing.xl4 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text
        style={{
          fontSize: FontSize.h1,
          fontWeight: "bold",
          color: theme.textPrimary,
        }}
      >
        Airport Mode
      </Text>
      <Text
        style={{
          marginTop: Spacing.xs,
          fontSize: FontSize.body,
          color: theme.textSecondary,
        }}
      >
        Checks run on this device. Nothing is uploaded.
      </Text>

      <Text style={labelStyle}>Passport MRZ</Text>
      <TextInput
        value={passportText}
        onChangeText={setPassportText}
        placeholder="Paste the two MRZ lines"
        placeholderTextColor={theme.textSecondary}
        multiline
        autoCapitalize="characters"
        autoCorrect={false}
        style={[
          inputStyle,
          { minHeight: 96, textAlignVertical: "top", fontFamily: MONO },
        ]}
      />
      <TouchableOpacity
        onPress={useLatestPassport}
        disabled={!latestPassport}
        style={{ marginTop: Spacing.sm, opacity: latestPassport ? 1 : 0.4 }}
      >
        <Text
          style={{
            color: theme.accent,
            fontSize: FontSize.body,
            fontWeight: "600",
          }}
        >
          {latestPassport
            ? "Use latest passport scan"
            : "No saved passport scan yet"}
        </Text>
      </TouchableOpacity>

      <Text style={labelStyle}>Boarding pass</Text>
      <TextInput
        value={boardingPass}
        onChangeText={setBoardingPass}
        placeholder="Scan the barcode or paste the BCBP payload"
        placeholderTextColor={theme.textSecondary}
        autoCapitalize="characters"
        autoCorrect={false}
        style={[inputStyle, { fontFamily: MONO }]}
      />
      <TouchableOpacity
        onPress={() => setScannerOpen(true)}
        style={{ marginTop: Spacing.sm }}
      >
        <Text
          style={{
            color: theme.accent,
            fontSize: FontSize.body,
            fontWeight: "600",
          }}
        >
          Scan barcode
        </Text>
      </TouchableOpacity>

      <Text style={labelStyle}>Travel date (optional)</Text>
      <TextInput
        value={travelDateText}
        onChangeText={setTravelDateText}
        placeholder="YYYY-MM-DD or DD/MM/YYYY"
        placeholderTextColor={theme.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        style={inputStyle}
      />
      {!travelDate.ok && (
        <Text
          style={{
            marginTop: Spacing.xs,
            color: theme.error,
            fontSize: FontSize.caption,
          }}
        >
          Use YYYY-MM-DD or DD/MM/YYYY.
        </Text>
      )}

      {result && <VerificationCard result={result} />}

      <Text
        style={{
          marginTop: Spacing.xl2,
          fontSize: FontSize.caption,
          color: theme.textSecondary,
          lineHeight: 18,
        }}
      >
        These checks combine the passport MRZ, passport expiry and the boarding
        pass. They are not a substitute for the airline&apos;s own check-in.
      </Text>

      <BarcodeScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanned={(data) => {
          setBoardingPass(data);
          setScannerOpen(false);
        }}
      />
    </ScrollView>
  );
}