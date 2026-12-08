import { Text, View } from "react-native";

import { FontSize, Radius, Spacing } from "@/constants/typography";
import type {
  CheckStatus,
  TravelCheckResult,
} from "@/domains/verification/travelCheck";
import { useTheme } from "@/hooks/useTheme";

const ICON: Record<CheckStatus, string> = {
  pass: "✓",
  warn: "!",
  fail: "✕",
};

const TITLE: Record<CheckStatus, string> = {
  pass: "Ready to travel",
  warn: "Review required",
  fail: "Not cleared",
};

const SUBTITLE: Record<CheckStatus, string> = {
  pass: "All document checks passed.",
  warn: "Some details need a human check.",
  fail: "Do not proceed until this is resolved.",
};

interface Props {
  result: TravelCheckResult;
}

/** Local-only Airport Mode result: overall status plus each check's reason. */
export function VerificationCard({ result }: Props) {
  const theme = useTheme();

  const color =
    result.overall === "pass"
      ? theme.success
      : result.overall === "warn"
        ? theme.warning
        : theme.error;

  const checkColor = (status: CheckStatus) =>
    status === "pass"
      ? theme.success
      : status === "warn"
        ? theme.warning
        : theme.error;

  return (
    <View
      style={{
        backgroundColor: theme.surface,
        borderRadius: Radius.card,
        borderWidth: 1,
        borderColor: color,
        padding: Spacing.lg,
        marginTop: Spacing.lg,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: Radius.badge,
            backgroundColor: color,
            alignItems: "center",
            justifyContent: "center",
            marginRight: Spacing.md,
          }}
        >
          <Text
            style={{
              color: theme.background,
              fontSize: FontSize.h2,
              fontWeight: "bold",
            }}
          >
            {ICON[result.overall]}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontSize: FontSize.h2,
              fontWeight: "bold",
              color: color,
            }}
          >
            {TITLE[result.overall]}
          </Text>
          <Text style={{ fontSize: FontSize.caption, color: theme.textSecondary }}>
            {SUBTITLE[result.overall]}
          </Text>
        </View>
      </View>

      {result.boardingPass && (
        <Text
          style={{
            marginTop: Spacing.md,
            fontSize: FontSize.body,
            color: theme.textPrimary,
          }}
        >
          {result.boardingPass.passengerName} · {result.boardingPass.from} →{" "}
          {result.boardingPass.to} · {result.boardingPass.carrier}
          {result.boardingPass.flightNumber}
        </Text>
      )}

      <View style={{ marginTop: Spacing.md }}>
        {result.checks.map((check) => (
          <View
            key={check.id}
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              paddingVertical: Spacing.xs,
            }}
          >
            <Text
              style={{
                width: 20,
                fontSize: FontSize.body,
                fontWeight: "bold",
                color: checkColor(check.status),
              }}
            >
              {ICON[check.status]}
            </Text>
            <Text
              style={{
                flex: 1,
                fontSize: FontSize.body,
                color: theme.textSecondary,
                lineHeight: 20,
              }}
            >
              {check.message}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}