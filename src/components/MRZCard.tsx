import { Text, View } from "react-native";

import { FontSize, Radius, Spacing } from "@/constants/typography";
import type { Td3ParseResult } from "@/domains/documents/processors/mrzParser";
import { useTheme } from "@/hooks/useTheme";

interface Props {
  result: Td3ParseResult;
}

/**
 * Local-only summary of a validated TD3 passport MRZ. It renders extracted
 * values but never logs or uploads them; persistence is decided by the caller.
 */
export function MRZCard({ result }: Props) {
  const theme = useTheme();

  const value = (key: string): string =>
    result.fields.find((field) => field.key === key)?.value ?? "—";

  const name = [value("mrz.surname"), value("mrz.given_names")]
    .filter((part) => part && part !== "—")
    .join(", ");

  const rows = [
    { label: "Name", value: name || "—" },
    { label: "Passport no.", value: value("mrz.document_number") },
    { label: "Nationality", value: value("mrz.nationality") },
    { label: "Date of birth", value: value("mrz.date_of_birth") },
    { label: "Date of expiry", value: value("mrz.date_of_expiry") },
  ];

  return (
    <View
      style={{
        backgroundColor: theme.surface,
        borderRadius: Radius.card,
        padding: Spacing.lg,
        marginBottom: Spacing.md,
        borderWidth: 1,
        borderColor: theme.success,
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
            color: theme.textPrimary,
          }}
        >
          🪪 Passport MRZ
        </Text>
        <View
          style={{
            backgroundColor: result.repaired ? theme.warning : theme.success,
            borderRadius: Radius.badge,
            paddingHorizontal: Spacing.sm,
            paddingVertical: 2,
          }}
        >
          <Text
            style={{
              color: theme.background,
              fontSize: FontSize.badge,
              fontWeight: "bold",
            }}
          >
            {result.repaired ? "✓ Checked (repaired)" : "✓ Checks passed"}
          </Text>
        </View>
      </View>

      {rows.map((row) => (
        <View
          key={row.label}
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            paddingVertical: Spacing.xs,
          }}
        >
          <Text
            style={{ fontSize: FontSize.body, color: theme.textSecondary }}
          >
            {row.label}
          </Text>
          <Text
            style={{
              flexShrink: 1,
              marginLeft: Spacing.md,
              textAlign: "right",
              fontSize: FontSize.body,
              fontWeight: "600",
              color: theme.textPrimary,
            }}
          >
            {row.value}
          </Text>
        </View>
      ))}

      <Text
        style={{
          marginTop: Spacing.md,
          fontSize: FontSize.caption,
          color: theme.textSecondary,
        }}
      >
        Parsed on this device. Passport fields stay local unless you choose to
        upload.
      </Text>
    </View>
  );
}
