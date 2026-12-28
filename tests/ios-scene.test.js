// iOS-Start unter dem iOS-27-SDK: ohne Scene-Lifecycle beendet UIKit die App sofort.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const lies = (p) => readFileSync(new URL(p, import.meta.url).pathname, 'utf-8');

const appJson = JSON.parse(lies('../mobile/app.json'));
const infoPlist = lies('../mobile/ios/PlietschePlnn/Info.plist');
const appDelegate = lies('../mobile/ios/PlietschePlnn/AppDelegate.swift');
const sceneDelegate = lies('../mobile/ios/PlietschePlnn/SceneDelegate.swift');
const projekt = lies('../mobile/ios/PlietschePlnn.xcodeproj/project.pbxproj');

const szene = {
  UIApplicationSupportsMultipleScenes: false,
  UISceneConfigurations: {
    UIWindowSceneSessionRoleApplication: [
      {
        UISceneConfigurationName: 'Default Configuration',
        UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
      },
    ],
  },
};

describe('iOS: Scene-Lifecycle', () => {
  it('steht in app.json, damit prebuild ihn in die Info.plist schreibt', () => {
    expect(appJson.expo.ios.infoPlist.UIApplicationSceneManifest).toEqual(szene);
  });

  it('meldet in der Info.plist den SceneDelegate an', () => {
    expect(infoPlist).toContain('<key>UIApplicationSceneManifest</key>');
    expect(infoPlist).toContain('<string>$(PRODUCT_MODULE_NAME).SceneDelegate</string>');
  });

  it('startet React über Expos SceneDelegate, nicht im AppDelegate', () => {
    expect(sceneDelegate).toMatch(/^class SceneDelegate: ExpoAppSceneDelegate \{$/m);
    expect(sceneDelegate).toContain('@objc(SceneDelegate)');
    expect(appDelegate).toContain('class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {');
    expect(appDelegate).not.toContain('UIWindow(frame: UIScreen.main.bounds)');
    expect(appDelegate).not.toContain('startReactNative(');
  });

  it('übersetzt den SceneDelegate mit', () => {
    expect(projekt).toContain('/* SceneDelegate.swift in Sources */ = {isa = PBXBuildFile;');
    expect(projekt).toContain('path = PlietschePlnn/SceneDelegate.swift;');
    expect(projekt.match(/SceneDelegate\.swift in Sources \*\/,/g)).toHaveLength(1);
  });
});
