import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { sourceModule } from "./helpers/load-portal-module.mjs";
const { prepareProfilePhoto } = sourceModule("profile-photo-image", {
  sharp: { default: sharp },
});

function photoAction({
  roles = ["employee"],
  rpcError = null,
  photoKey = null,
} = {}) {
  const calls = [];
  const query = {
    select() {
      return this;
    },
    eq(key, value) {
      calls.push(["filter", key, value]);
      return this;
    },
    async maybeSingle() {
      return {
        data: { id: "target", profile_photo_key: photoKey },
        error: null,
      };
    },
  };
  const storage = {
    async upload(key) {
      calls.push(["upload", key]);
      return { error: null };
    },
    async remove(keys) {
      calls.push(["remove", ...keys]);
      return { error: null };
    },
  };
  const { saveProfilePhoto } = sourceModule("profile-photo-actions", {
    "next/cache": { revalidatePath: () => calls.push(["revalidate"]) },
    "@/features/access/employee-access": {
      getEmployeeAccess: async () => ({
        status: "ready",
        employee: { id: "actor", organization_id: "org" },
        roles,
      }),
    },
    "@/lib/supabase/server": {
      createClient: async () => ({
        from: () => query,
        storage: { from: () => storage },
        rpc: async (name, args) => {
          calls.push(["rpc", name, args]);
          return { error: rpcError };
        },
      }),
    },
    "./profile-photo-image": {
      prepareProfilePhoto: async () => Buffer.from("processed image"),
    },
  });
  return { saveProfilePhoto, calls };
}
function form(target = "actor", operation = "upload", expected = "") {
  const body = new FormData();
  body.set("employee_id", target);
  body.set("operation", operation);
  body.set("expected_key", expected);
  body.set("photo", new File(["image"], "image.png", { type: "image/png" }));
  return body;
}
test("employee cannot change another employee photo through the server action", async () => {
  const { saveProfilePhoto, calls } = photoAction();
  const result = await saveProfilePhoto({}, form("other"));
  assert.equal(result.ok, false);
  assert.equal(calls.length, 0);
});
test("HR upload scopes employee lookup, saves immutable key, then cleans previous photo", async () => {
  const { saveProfilePhoto, calls } = photoAction({
    roles: ["hr"],
    photoKey: "old-photo",
  });
  const result = await saveProfilePhoto(
    {},
    form("target", "upload", "old-photo"),
  );
  assert.equal(result.ok, true);
  assert.ok(calls.some((call) => call.join() === "filter,organization_id,org"));
  const rpc = calls.find((call) => call[0] === "rpc");
  assert.equal(rpc[2].target, "target");
  assert.match(rpc[2].new_key, /^org\/target\/[0-9a-f-]+\.jpg$/);
  assert.deepEqual(
    calls.find((call) => call[0] === "remove"),
    ["remove", "old-photo"],
  );
});
test("failed photo pointer save removes new upload and preserves previous object", async () => {
  const { saveProfilePhoto, calls } = photoAction({
    photoKey: "old-photo",
    rpcError: { code: "P0001", message: "Photo changed" },
  });
  const result = await saveProfilePhoto(
    {},
    form("actor", "upload", "old-photo"),
  );
  assert.equal(result.ok, false);
  const removed = calls.find((call) => call[0] === "remove");
  assert.notEqual(removed[1], "old-photo");
  assert.match(removed[1], /\.jpg$/);
});
test("removal clears reference before deleting old image and stale actions do no upload", async () => {
  const { saveProfilePhoto, calls } = photoAction({ photoKey: "old-photo" });
  const result = await saveProfilePhoto(
    {},
    form("actor", "remove", "old-photo"),
  );
  assert.equal(result.ok, true);
  assert.equal(
    calls.some((call) => call[0] === "upload"),
    false,
  );
  assert.equal(calls.find((call) => call[0] === "rpc")[2].new_key, null);
  const stale = photoAction({ photoKey: "newer-photo" });
  const rejected = await stale.saveProfilePhoto(
    {},
    form("actor", "upload", "old-photo"),
  );
  assert.equal(rejected.ok, false);
  assert.equal(
    stale.calls.some((call) => call[0] === "upload"),
    false,
  );
});
test("profile photos are decoded, square resized, JPEG re-encoded and metadata stripped", async () => {
  const original = await sharp({
    create: { width: 100, height: 150, channels: 3, background: "#0099cc" },
  })
    .png()
    .withMetadata()
    .toBuffer();
  const output = await prepareProfilePhoto(original, "image/png");
  const info = await sharp(output).metadata();
  assert.equal(info.format, "jpeg");
  assert.equal(info.width, 512);
  assert.equal(info.height, 512);
  assert.equal(info.exif, undefined);
  assert.equal(info.icc, undefined);
});
test("fake, empty, oversized and unsupported photo input is rejected", async () => {
  for (const [bytes, type] of [
    [Buffer.from("not an image"), "image/jpeg"],
    [Buffer.alloc(0), "image/png"],
    [Buffer.alloc(2097153), "image/jpeg"],
    [Buffer.from("<svg/>"), "image/svg+xml"],
  ])
    await assert.rejects(prepareProfilePhoto(bytes, type));
});
