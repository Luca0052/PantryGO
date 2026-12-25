import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import ReceiptCaptureScreen from '../../../src/app/receipt/capture';

jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  getMediaLibraryPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  getPendingResultAsync: jest.fn(),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({
    replace: jest.fn(),
    push: jest.fn(),
    back: jest.fn(),
  }),
  useNavigation: () => ({
    addListener: jest.fn(() => jest.fn()),
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

jest.mock('../../../src/presentation/hooks/useBlockHardwareBack', () => ({
  useBlockHardwareBack: jest.fn(),
}));

jest.mock('../../../src/presentation/context/AppContext', () => ({
  useAppContext: () => ({
    container: {
      uploadAndProcessReceipt: {
        execute: jest.fn(),
      },
    },
    household: { id: 'hh-1', name: 'Mi casa' },
    isDemoMode: false,
    handleHouseholdError: jest.fn(async () => false),
  }),
}));

const mockedPicker = ImagePicker as jest.Mocked<typeof ImagePicker>;

function buildPickedPhoto(uri: string): ImagePicker.ImagePickerAsset {
  return {
    uri,
    width: 1080,
    height: 1920,
    mimeType: 'image/jpeg',
    fileSize: 220_000,
    type: 'image',
    fileName: 'ticket.jpg',
    assetId: null,
    base64: null,
    exif: null,
    duration: null,
  };
}

describe('ReceiptCaptureScreen camera reliability', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedPicker.getPendingResultAsync.mockResolvedValue([]);
    mockedPicker.getCameraPermissionsAsync.mockResolvedValue({
      granted: true,
      canAskAgain: true,
      status: 'granted' as ImagePicker.PermissionStatus,
      expires: 'never',
    });
    mockedPicker.getMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: true,
      canAskAgain: true,
      status: 'granted' as ImagePicker.PermissionStatus,
      expires: 'never',
    });
  });

  it('should_open_camera_via_fast_permission_check_without_base64_and_auto_open_in_app_cropper_for_sequential_photos', async () => {
    // Arrange
    mockedPicker.launchCameraAsync
      .mockResolvedValueOnce({
        canceled: false,
        assets: [buildPickedPhoto('file:///tmp/cam-1.jpg')],
      })
      .mockResolvedValueOnce({
        canceled: false,
        assets: [buildPickedPhoto('file:///tmp/cam-2.jpg')],
      });

    const { getByText, queryByText } = render(<ReceiptCaptureScreen />);

    // Act 1: First shot via "Tomar foto"
    fireEvent.press(getByText('Tomar foto'));

    await waitFor(() => {
      expect(getByText('Orden de lectura (1/6)')).toBeTruthy();
    });

    // Assert 1: Must NOT invoke requestCameraPermissionsAsync when already granted
    expect(mockedPicker.getCameraPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mockedPicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(mockedPicker.launchCameraAsync).toHaveBeenNthCalledWith(1, {
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.82,
      exif: false,
      base64: false,
    });

    // In-app crop modal auto-opens for the new camera photo when cropBeforeScan is ON
    expect(getByText('Recortar Foto única')).toBeTruthy();

    // Close crop modal (keeping the captured photo safely in the queue!)
    fireEvent.press(getByText('Aplicar recorte'));
    await waitFor(() => {
      expect(queryByText('Recortar Foto única')).toBeNull();
    });

    // Act 2: Second shot via "+ Foto cámara"
    fireEvent.press(getByText('+ Foto cámara'));

    await waitFor(() => {
      expect(getByText('Orden de lectura (2/6)')).toBeTruthy();
    });
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(2);
    expect(mockedPicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
  });

  it('should_retry_camera_launch_automatically_on_transient_android_permission_transition_error', async () => {
    // Arrange: Simulate Android IntArray(0) transition race where first call rejects even though permission is granted
    mockedPicker.launchCameraAsync
      .mockRejectedValueOnce(new Error('User rejected permissions'))
      .mockResolvedValueOnce({
        canceled: false,
        assets: [buildPickedPhoto('file:///tmp/retried.jpg')],
      });

    const { getByText, queryByText } = render(<ReceiptCaptureScreen />);

    // Act
    fireEvent.press(getByText('Tomar foto'));

    // Assert
    await waitFor(
      () => {
        expect(getByText('Orden de lectura (1/6)')).toBeTruthy();
      },
      { timeout: 3000 },
    );
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(2);
    expect(
      queryByText(
        'No pudimos abrir la cámara en este momento. Esperá un segundo y tocá el botón nuevamente.',
      ),
    ).toBeNull();
  });

  it('should_prevent_duplicate_camera_launches_on_rapid_double_tap', async () => {
    // Arrange: Keep launchCameraAsync pending until explicitly resolved
    let resolveCamera: ((val: ImagePicker.ImagePickerResult) => void) | null = null;
    mockedPicker.launchCameraAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCamera = resolve;
        }),
    );

    const { getByText } = render(<ReceiptCaptureScreen />);
    const cameraButton = getByText('Tomar foto');

    // Act: Double-tap rapidly before native activity finishes
    fireEvent.press(cameraButton);
    fireEvent.press(cameraButton);

    await waitFor(() => {
      expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      resolveCamera?.({ canceled: true, assets: null });
    });

    // Assert
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(1);
  });

  it('should_show_settings_action_when_camera_permission_is_permanently_blocked', async () => {
    // Arrange
    const openSettingsSpy = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    mockedPicker.getCameraPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
      status: 'denied' as ImagePicker.PermissionStatus,
      expires: 'never',
    });

    const { getByText } = render(<ReceiptCaptureScreen />);

    // Act
    fireEvent.press(getByText('Tomar foto'));

    await waitFor(() => {
      expect(
        getByText(
          'El permiso de cámara está desactivado para PantryGO. Habilitalo desde los ajustes del teléfono.',
        ),
      ).toBeTruthy();
    });

    fireEvent.press(getByText('Abrir ajustes de permisos'));

    // Assert
    expect(openSettingsSpy).toHaveBeenCalledTimes(1);
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    openSettingsSpy.mockRestore();
  });

  it('should_recover_captured_photo_from_getPendingResultAsync_after_android_activity_recreation', async () => {
    // Arrange
    mockedPicker.getPendingResultAsync.mockResolvedValue([
      {
        canceled: false,
        assets: [buildPickedPhoto('file:///tmp/recovered-after-kill.jpg')],
      },
    ]);

    // Act
    const { getByText } = render(<ReceiptCaptureScreen />);

    // Assert
    await waitFor(() => {
      expect(getByText('Orden de lectura (1/6)')).toBeTruthy();
    });
  });
});
