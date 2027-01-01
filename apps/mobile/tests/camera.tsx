// A camera without a phone. What it sees is `camera.sees`, and `camera.pictures` has each picture that
// was ever taken: whether it is still there, `onPhone` of files.ts says.

import { useImperativeHandle, type ComponentType, type Ref } from "react";

import { onPhone } from "./files";

export const camera = {
  allows: true,
  /** How often someone was asked. */
  asked: 0,
  /** What a picture has in it, or what goes wrong when it is taken. */
  sees: new Uint8Array() as Uint8Array | Error,
  pictures: [] as string[],
  options: [] as object[],
  /** What a picture waits for. */
  slow: Promise.resolve(),
};
export function newCamera(): void {
  Object.assign(camera, {
    ...{ allows: true, asked: 0, sees: new Uint8Array() },
    ...{ pictures: [], options: [], slow: Promise.resolve() },
  });
}

export const Camera = {
  requestCameraPermissionsAsync: async () => {
    camera.asked++;
    return { granted: camera.allows };
  },
};

const CameraHost = "CameraView" as unknown as ComponentType<object>;

export function CameraView({ ref, ...props }: { ref?: Ref<object> }) {
  useImperativeHandle(ref, () => ({
    takePictureAsync: async (options: object) => {
      camera.options.push(options);
      await camera.slow;
      if (camera.sees instanceof Error) throw camera.sees;
      const uri = `file:///cache/Camera/${camera.pictures.length}.jpg`;
      camera.pictures.push(uri);
      onPhone.set(uri, camera.sees);
      return { uri, width: 640, height: 480 };
    },
  }));
  return <CameraHost {...props} />;
}
