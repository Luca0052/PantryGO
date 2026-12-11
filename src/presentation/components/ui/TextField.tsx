import React from 'react';
import { StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface TextFieldProps extends TextInputProps {
  readonly label: string;
  readonly error?: string | null;
}

export function TextField({
  label,
  error,
  style,
  ...rest
}: TextFieldProps): React.JSX.Element {
  return (
    <View style={styles.container}>
      <Text maxFontSizeMultiplier={1.3} style={styles.label}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        maxFontSizeMultiplier={1.3}
        placeholderTextColor={colors.textSecondary}
        style={[styles.input, error ? styles.inputError : undefined, style]}
        {...rest}
      />
      {error ? (
        <Text maxFontSizeMultiplier={1.3} style={styles.errorText}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  label: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  input: {
    minHeight: 46,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.body,
    color: colors.textPrimary,
  },
  inputError: {
    borderColor: colors.danger,
  },
  errorText: {
    fontSize: typography.small,
    color: colors.danger,
  },
});
