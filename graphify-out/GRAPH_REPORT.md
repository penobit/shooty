# Graph Report - shooty (2026-12-16)

## Corpus Check

- 10 files · ~221,625 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary

- 2978 nodes · 8625 edges · 129 communities (110 shown, 19 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 156 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)

- bomb-sites cluster
- finishWeaponHandSwitch cluster
- armor-plate cluster
- Host cluster
- setLampRing cluster
- clearImpacts cluster
- getWorldFirearmModel cluster
- CameraMode cluster
- toListenerSpace cluster
- shatterGlassAt cluster
- addHands cluster
- enemy cluster
- lineup cluster
- raycaster cluster
- impacts cluster
- raycaster cluster
- BOMB_ROUNDS cluster
- CAMERA_MODES cluster
- audio.test cluster
- EnemyUserData cluster
- armor-viewmodel cluster
- .constructor cluster
- enemies cluster
- pickSpawn cluster
- REVIVE_TIME_MS cluster
- .clear cluster
- bomb cluster
- updateGlass cluster
- hideArmorViewmodel cluster
- getAvatarList cluster
- corpses cluster
- player cluster
- client cluster
- GAME_MODE_NAMES cluster
- StageEnvironment cluster
- GlassPane cluster
- bunker cluster
- matchmaking cluster
- getQuality cluster
- third-person-camera cluster
- getSelectedMapKey cluster
- setAvatarDowned cluster
- buildHand cluster
- animations cluster
- AudioPosition cluster
- EnemyUserData cluster
- host-modes.test cluster
- quality cluster
- QualityName cluster
- spatial cluster
- hit-reactions cluster
- currentLoadout cluster
- loadout-panel cluster
- player-card cluster
- ui/hud cluster
- hasTeam cluster
- LineupMember cluster
- glass cluster
- hands cluster
- emitter cluster
- el cluster
- enemies cluster
- .setLoadout cluster
- package.json cluster
- tsconfig.json cluster
- buildEnemyModel cluster
- GameState cluster
- MenuStageMode cluster
- .send cluster
- Client cluster
- conn cluster
- main cluster
- traversal-hands cluster
- session-lifecycle.test cluster
- shooting.test cluster
- lineup-environment cluster
- ref_bun cluster
- Session cluster
- revive-markers cluster
- audio cluster
- maps/definitions cluster
- lineup-slots cluster
- el cluster
- collision cluster
- DOWNTOWN cluster
- shell cluster
- ui/scope cluster
- materials cluster
- LobbyState cluster
- LOW_HEALTH_FRACTION cluster
- session-host.test cluster
- armIK cluster
- loadout-preview cluster
- armor-pickups cluster
- Avatar cluster
- lanUrls cluster
- downed-pose cluster
- recoil cluster
- weapon-icon cluster
- catalog cluster
- killEnemy cluster
- armor-meter cluster
- dialog-picker cluster
- getCorpseDebug cluster
- .oxlintrc.json cluster
- scripts cluster
- ref_node_child_process cluster
- glass.test cluster
- shell.test cluster
- constants cluster
- HoldAction cluster
- fakeLocalStorage cluster
- ui/hud.test cluster
- footsteps cluster
- HoldActionPromptElement cluster
- dependencies cluster
- Runtime-generated textures cluster
- toggleWeaponHand cluster
- icons cluster
- Multiplayer networking cluster
- Five arenas cluster
- Web Components UI cluster
- conn cluster
- Private rooms cluster
- Lobby loadouts and spawn inventory cluster
- Strict TypeScript cluster

## God Nodes (most connected - your core abstractions)

1. `vitest` - 128 edges
2. `three` - 115 edges
3. `Host` - 93 edges
4. `TeamId` - 50 edges
5. `updatePlayer()` - 45 edges
6. `shoot()` - 38 edges
7. `getGroundHeight()` - 38 edges
8. `bind()` - 38 edges
9. `game` - 38 edges
10. `startMultiplayerMatch()` - 36 edges

## Surprising Connections (you probably didn't know these)

- `Entry` --references--> `RoomListing` [EXTRACTED]
  server/lan-server.ts → js/net/protocol.ts
- `host()` --calls--> `Host` [EXTRACTED]
  js/net/camera-mode.test.ts → js/net/host.ts
- `makeHost()` --calls--> `Host` [EXTRACTED]
  js/net/host-extra.test.ts → js/net/host.ts
- `makeHost()` --calls--> `Host` [EXTRACTED]
  js/net/host-lobby.test.ts → js/net/host.ts
- `Snapshot` --references--> `PoseState` [EXTRACTED]
  js/net/remote-players.ts → js/net/protocol.ts

## Import Cycles

- 2-file cycle: `js/systems/traversal-path.ts -> js/systems/traversal.ts -> js/systems/traversal-path.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/systems/pings.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/ads.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/weapon-inspect.ts -> js/systems/input.ts`
- 3-file cycle: `js/entities/glass.ts -> js/world/collision.ts -> js/world/map.ts -> js/entities/glass.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/pings.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/downed.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/downed.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/weapon-actions.ts -> js/systems/weapon-inspect.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/weapon-drops.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/weapon-inspect.ts -> js/systems/ads.ts`
- 3-file cycle: `js/systems/input.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/armor.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/armor.ts`
- 3-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 4-file cycle: `js/systems/input.ts -> js/systems/pings.ts -> js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 4-file cycle: `js/systems/downed.ts -> js/systems/input.ts -> js/systems/pings.ts -> js/systems/mp-game.ts -> js/systems/downed.ts`
- 4-file cycle: `js/net/remote-players.ts -> js/systems/enemy-ai.ts -> js/systems/game-flow.ts -> js/systems/pings.ts -> js/net/remote-players.ts`

## Hyperedges (group relationships)

- **Hosted multiplayer match flow** — multiplayer_peerjs_signalling, multiplayer_webrtc_star_topology, multiplayer_room_directory, multiplayer_quick_match, multiplayer_lobby_ready_up [EXTRACTED 1.00]

## Communities (129 total, 19 thin omitted)

### Community 0 - "bomb-sites cluster"

Cohesion: 0.05
Nodes (67): base, host(), LogConn, pose, SITES, makeHost(), MockConn, pose (+59 more)

### Community 1 - "finishWeaponHandSwitch cluster"

Cohesion: 0.05
Nodes (49): Client, connectedClient(), fake, FakeConnection, FakePeer, lobby, canTargetDrop(), getPoseEyeY() (+41 more)

### Community 2 - "armor-plate cluster"

Cohesion: 0.07
Nodes (68): clearImpacts(), hideSlideLegs(), getAvatarPosition(), getAvatarTeam(), cancelArmorUse(), setPlateAppliedHandler(), clearCorpses(), resetDeathCam() (+60 more)

### Community 3 - "Host cluster"

Cohesion: 0.07
Nodes (59): REVIVE_TIME_MS, setAvatarDowned(), syncBombHoldAction(), bindDowned(), bleedLeft(), canActLocally(), collectReviveMarkers(), DownedPlayer (+51 more)

### Community 4 - "setLampRing cluster"

Cohesion: 0.08
Nodes (62): updateSlideLegs(), getDualPistols(), finishWeaponHandSwitch(), getWeaponRestPosition(), gunGroup, knifeViewmodel, models, poseKnifeHands() (+54 more)

### Community 5 - "clearImpacts cluster"

Cohesion: 0.08
Nodes (7): Host, otherTeam(), TeamId, BombBinding, BombHoldState, ReviveCandidate, ReviveViewer

### Community 6 - "getWorldFirearmModel cluster"

Cohesion: 0.05
Nodes (53): PlayerInfo, candidates(), cycleSpectateTarget(), desired, dir, getSpectateTargetId(), lookAt, lookMatrix (+45 more)

### Community 7 - "CameraMode cluster"

Cohesion: 0.04
Nodes (67): displayHeldFirearm(), solveArm(), aimTmp, aimToBodyFrame(), AIR_FALL_EXT_L, AIR_FALL_EXT_R, AIR_FALL_L, AIR_FALL_R (+59 more)

### Community 8 - "toListenerSpace cluster"

Cohesion: 0.04
Nodes (64): setLampRing(), clearGlass(), setArenaHalf(), getWeaponDropPositionAt(), worldUV(), addMesh(), addProp(), addRotatedBoxCollider() (+56 more)

### Community 9 - "shatterGlassAt cluster"

Cohesion: 0.06
Nodes (45): _inverse, _offset, SpatialSource, toListenerSpace(), raycaster, selectWorldPistolMuzzle(), animateWalk(), armIK() (+37 more)

### Community 10 - "addHands cluster"

Cohesion: 0.05
Nodes (42): ARM, EnemyRenderResources, EnemyUserData, FLASH_FRONT_GEO, FLASH_SIDE_GEO, HitZone, LEG, renderResources (+34 more)

### Community 11 - "enemy cluster"

Cohesion: 0.10
Nodes (29): GameState, bindArrowNavigation(), buildKitIcon(), buildLoadoutPanel(), closeDialog(), currentLoadout(), el(), Inspect (+21 more)

### Community 12 - "lineup cluster"

Cohesion: 0.07
Nodes (44): getWorldFirearmModel(), addSoloDrop(), aimAtDrop(), applyArrivalAnim(), arm, axis, canSeeDrop(), contactEnd() (+36 more)

### Community 13 - "raycaster cluster"

Cohesion: 0.09
Nodes (41): shatterGlassAt(), DOWNED_SPEED_MUL, getAvatarColliders(), accelerateToward(), AIR_ACCEL, airAccelerate(), applyFriction(), applyLanding() (+33 more)

### Community 14 - "impacts cluster"

Cohesion: 0.14
Nodes (38): isMapKey(), isCameraMode(), isGameMode(), parseRoomListings(), cleanName(), isFirearmKey(), isHoldActionKind(), isRecord() (+30 more)

### Community 15 - "raycaster cluster"

Cohesion: 0.09
Nodes (20): onStoreChange(), LineupMember, BODY_CLASS, createMiniPlate(), FADE_MS, hasTeam(), isTeamLobby(), lobbyLayout() (+12 more)

### Community 16 - "BOMB_ROUNDS cluster"

Cohesion: 0.06
Nodes (39): dependencies, dexie@^4.4.7, peerjs@^1.5.5, three@0.160.0, devDependencies, fake-indexeddb@^6.2.9, jsdom@^31.0.1, @types/bun@^1.4.5 (+31 more)

### Community 17 - "CAMERA_MODES cluster"

Cohesion: 0.09
Nodes (40): disposeEnemyModel(), getEnemyRenderResources(), setEnemyHitFlash(), TEAM_COLORS, advanceTraversal(), applyAvatarStyle(), avatarDamaged(), avatars (+32 more)

### Community 18 - "audio.test cluster"

Cohesion: 0.06
Nodes (39): bone(), buildHand(), _dir, _f, FINGER_LEN, _g, _gf, _gp (+31 more)

### Community 19 - "EnemyUserData cluster"

Cohesion: 0.07
Nodes (20): defaultDeps, findMatch(), fail(), poll(), settle(), status(), MatchmakingStatus, MatchSearch (+12 more)

### Community 20 - "armor-viewmodel cluster"

Cohesion: 0.07
Nodes (35): EnemyUserData, applyTraversalPose(), blendLeg(), blendQuat(), clearRoll(), CLIMB_KEYS, eulerTmp, gripLedge() (+27 more)

### Community 21 - ".constructor cluster"

Cohesion: 0.12
Nodes (31): createEnemy(), ENEMY_ARMOR, findSpawnSpot(), SPAWN_DISTANCES, spawnEnemies(), SpawnSpot, displayHeldFirearm, world (+23 more)

### Community 22 - "enemies cluster"

Cohesion: 0.11
Nodes (31): playNoise(), playTone(), camera, beepInterval(), bindBombHold(), bombDisposables, bombHoldCandidate(), buildBomb() (+23 more)

### Community 23 - "pickSpawn cluster"

Cohesion: 0.09
Nodes (32): buildHand(), buildWeaponPalm(), areReviveHandsVisible(), buildArm(), buildHand(), forward, leftArm, leftHand (+24 more)

### Community 24 - "REVIVE_TIME_MS cluster"

Cohesion: 0.09
Nodes (35): CameraMode, DEFAULT_EMBLEM, defaultProfile(), emit(), isNetMode(), isRecord(), isValidEmblem(), isValidName() (+27 more)

### Community 25 - ".clear cluster"

Cohesion: 0.11
Nodes (14): DEFAULT_MAP, MAP_KEYS, MAPS, getSelectedMapKey(), setSelectedMap(), MapKey, getPrefs(), GameFpsCounterElement (+6 more)

### Community 26 - "bomb cluster"

Cohesion: 0.12
Nodes (34): listRooms(), getLoadout(), buildLoadoutSummary(), errText(), netLabel(), teamCapacity(), createRoomBrowser(), backToLobby() (+26 more)

### Community 27 - "updateGlass cluster"

Cohesion: 0.10
Nodes (30): PlayerState, BODY_SAMPLES, bodyTopAt(), clamp01(), CLIMB_MAX_HEIGHT, detectTraversal(), farEnd(), free() (+22 more)

### Community 28 - "hideArmorViewmodel cluster"

Cohesion: 0.09
Nodes (32): CAMERA_MODES, openSettingsDialog(), teamColor(), buildOverlays(), CAMERA_DESCRIPTIONS, clearLobbyWidgets(), currentMode(), decorate() (+24 more)

### Community 29 - "getAvatarList cluster"

Cohesion: 0.13
Nodes (14): LineupStageFactory, lineupTeam(), LobbyLineup, LobbyLineupElement, placePlate(), createMemberPlate(), createOpenPlate(), createSilhouette() (+6 more)

### Community 30 - "corpses cluster"

Cohesion: 0.14
Nodes (25): BOMB_ROUNDS, GAME_MODE_NAMES, RoomListing, TEAM_NAMES, CAMERA_LABELS, el(), formatClock(), formatElapsed() (+17 more)

### Community 31 - "player cluster"

Cohesion: 0.25
Nodes (25): addHands(), at(), ball(), cyl(), rbox(), UP, buildAug(), olive (+17 more)

### Community 32 - "client cluster"

Cohesion: 0.08
Nodes (32): applyImpulse(), AXES, Body, collideGround(), collidePair(), collideWalls(), ContactPoint, Corpse (+24 more)

### Community 33 - "GAME_MODE_NAMES cluster"

Cohesion: 0.13
Nodes (27): hideArmorViewmodel(), ARMOR_USE_TIME, ArmorPickup, canUseArmorPlate(), collectPickup(), cue, finishArmorUse(), getArmorLower() (+19 more)

### Community 34 - "StageEnvironment cluster"

Cohesion: 0.08
Nodes (25): addShard(), buildFragments(), createGlassPane(), GLASS_GRAVITY, GlassPane, glassTargets, makeShardMaterial(), paneMat (+17 more)

### Community 35 - "GlassPane cluster"

Cohesion: 0.10
Nodes (25): adsSpring, approach(), boom, castDir, castFraction(), desired, forward, getThirdPersonCameraCloseness() (+17 more)

### Community 36 - "bunker cluster"

Cohesion: 0.11
Nodes (16): AddHandsOptions, buildAK47(), wood, buildFirearmModel(), dualPistolModels, existingModels, isExistingModel(), muzzleWorldPosition (+8 more)

### Community 37 - "matchmaking cluster"

Cohesion: 0.17
Nodes (18): AudioPosition, SoundBank, SoundCue, sounds, calls, ar, baseByCategory, knife (+10 more)

### Community 38 - "getQuality cluster"

Cohesion: 0.08
Nodes (5): isWalkingOverDrop(), WeaponAction, WeaponPose, HostSession, loadoutWeapons()

### Community 39 - "third-person-camera cluster"

Cohesion: 0.16
Nodes (22): getQuality(), buildMaps(), canvasOf(), clamp01(), fbm(), makeBrickTexture(), makeCheckerTexture(), makeConcreteFloorMaps() (+14 more)

### Community 40 - "getSelectedMapKey cluster"

Cohesion: 0.10
Nodes (25): applyReloadPose(), ease(), _grip, HAND, HAND_NO_BOLT, HandPoint, MAG_GRIP, MagState (+17 more)

### Community 41 - "setAvatarDowned cluster"

Cohesion: 0.15
Nodes (24): updateGlass(), updateCorpses(), awayDir, isDeathCamActive(), isDeathCamComplete(), lookAt, Phase, smooth() (+16 more)

### Community 42 - "buildHand cluster"

Cohesion: 0.11
Nodes (6): HoldAction, poseDistance(), ClientMsg, HoldActionKind, ClientSession, HoldActionSender

### Community 43 - "animations cluster"

Cohesion: 0.13
Nodes (24): applyQuality(), applyStoredQuality(), applySun(), FPS_KEY, getQualityName(), isBoolean(), isFpsShown(), isQualityName() (+16 more)

### Community 44 - "AudioPosition cluster"

Cohesion: 0.11
Nodes (23): Applied, applyDip(), applyHitReaction(), applyRotation(), _axis, Channel, channel(), classify() (+15 more)

### Community 45 - "EnemyUserData cluster"

Cohesion: 0.15
Nodes (20): assignSlots(), assignTeamSlots(), layoutSlots(), MAX_VISIBLE_SLOTS, SEAT_ORDER, slotEntrySide(), SlotMember, SlotPosition (+12 more)

### Community 46 - "host-modes.test cluster"

Cohesion: 0.12
Nodes (23): acquireParticle(), Decal, decalQuat, decalRoll, emit(), freeDecals, freeParticles, getParticleGeometry() (+15 more)

### Community 47 - "quality cluster"

Cohesion: 0.10
Nodes (12): Emitter, Events, act(), enterLobby(), hooks, hud, lineupState, makeSession() (+4 more)

### Community 48 - "QualityName cluster"

Cohesion: 0.12
Nodes (24): ammoEl, armorBreakEl, crosshairEl, dmgDirRoot, DmgMarker, dmgMarkers, enemyCountEl, hitMarkerEl (+16 more)

### Community 50 - "hit-reactions cluster"

Cohesion: 0.13
Nodes (19): castImpactRay(), getImpactTargets(), applyShotSpread(), computeThirdPersonShot(), euler, eyeScratch, FORWARD, getViewDirection() (+11 more)

### Community 51 - "currentLoadout cluster"

Cohesion: 0.13
Nodes (12): buildEmblem(), closeDialog(), EMBLEM_IDS, EmblemId, EMBLEMS, EmblemShape, isEmblemId(), NAME_MAX (+4 more)

### Community 52 - "loadout-panel cluster"

Cohesion: 0.17
Nodes (5): StageEnvironment, SlotLayout, slotPosition(), slotYaw(), LineupStage

### Community 53 - "player-card cluster"

Cohesion: 0.14
Nodes (10): MenuStageMode, el(), MenuShell, MenuShellElement, msg, stage, MenuAction, MenuLayout (+2 more)

### Community 54 - "ui/hud cluster"

Cohesion: 0.16
Nodes (12): LoadoutWeaponPreviewElement, webglAvailable(), buildHeadshotIcon(), buildWeaponIcon(), camera, getRenderer(), scene, urls (+4 more)

### Community 55 - "hasTeam cluster"

Cohesion: 0.20
Nodes (16): FirearmCategory, isKitKey(), KIT_KEYS, KitDefinition, KITS, DEFAULT_LOADOUT, defaultLoadoutForKit(), isFirearmKey() (+8 more)

### Community 56 - "LineupMember cluster"

Cohesion: 0.14
Nodes (13): renderer, boot(), booted, calls, initStore(), animate(), clock, f (+5 more)

### Community 57 - "glass cluster"

Cohesion: 0.12
Nodes (19): QUALITY_PRESETS, openDialog(), Keybind, KEYBIND_GROUPS, KeybindGroup, CATEGORY_INFO, closeDialog(), closeSettingsDialog() (+11 more)

### Community 58 - "hands cluster"

Cohesion: 0.10
Nodes (19): BUILDING_A, BUILDING_B, BUILDING_C, BUILDING_D, BUILDING_E, BUILDINGS, DoorSpec, DOWNTOWN_PITS (+11 more)

### Community 59 - "emitter cluster"

Cohesion: 0.14
Nodes (14): getAvatar(), getAvatarList(), getPings(), dot(), dpr, GameMinimapElement, getMinimap(), hex() (+6 more)

### Community 60 - "el cluster"

Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, esModuleInterop, isolatedModules, lib, module, moduleResolution, noEmit (+11 more)

### Community 61 - "enemies cluster"

Cohesion: 0.19
Nodes (18): damageGlass(), spawnImpact(), DualPistol, alertEnemiesNear(), alertEnemy(), isHoldActionActive(), castThroughGlass(), fireGun() (+10 more)

### Community 62 - ".setLoadout cluster"

Cohesion: 0.15
Nodes (16): addDecal(), DECAL_CAP, DECAL_FADE, DECAL_LIFE, decals, getDecalGeometry(), impacts, PARTICLE_POOL_SIZE (+8 more)

### Community 63 - "package.json cluster"

Cohesion: 0.22
Nodes (14): PingTarget, getAvatarHitMeshes(), sendMultiplayerPing(), acceptPing(), direction, makeBar(), makeMarker(), Marker (+6 more)

### Community 64 - "tsconfig.json cluster"

Cohesion: 0.22
Nodes (14): enemies, f, canToggleViewMode(), getMatchCameraMode(), getViewMode(), isThirdPerson(), Listener, listeners (+6 more)

### Community 65 - "buildEnemyModel cluster"

Cohesion: 0.20
Nodes (9): BUNKER, BUNKER_INTERIOR, COURTYARD, COURTYARD_INTERIOR, FOUNDRY, FOUNDRY_INTERIOR, border(), lowWall() (+1 more)

### Community 66 - "GameState cluster"

Cohesion: 0.15
Nodes (14): buildEnemyModel(), add(), hAdd(), makeArm(), makeLeg(), segment(), boots, kneePads (+6 more)

### Community 67 - "MenuStageMode cluster"

Cohesion: 0.15
Nodes (8): conn(), setup(), advance(), goLive(), join(), join(), conn(), setup()

### Community 68 - ".send cluster"

Cohesion: 0.16
Nodes (10): LampFixture, LAMPS, pointLights, sun, fixtures, FOG_COLOR, scene, SUN_DIR (+2 more)

### Community 69 - "Client cluster"

Cohesion: 0.24
Nodes (11): player, MAX_HP, f, clamp(), damageLocalPlayer(), getLastLocalDamageAt(), noteLocalDamage(), setLocalVitals() (+3 more)

### Community 70 - "conn cluster"

Cohesion: 0.15
Nodes (15): areTraversalHandsVisible(), forward, gripPoint, HandPose, leftArm, leftHand, place(), plantedHandPose() (+7 more)

### Community 71 - "main cluster"

Cohesion: 0.14
Nodes (7): DB_NAME, defaultPrefs(), flushStore(), resetStoreForTests(), StoreSection, fakeLocalStorage(), reload()

### Community 72 - "traversal-hands cluster"

Cohesion: 0.20
Nodes (11): buildEnvironment(), accent(), box(), buildEnvMap(), crate(), keep(), line(), mesh() (+3 more)

### Community 73 - "session-lifecycle.test cluster"

Cohesion: 0.16
Nodes (10): updatePrefs(), buildDialogPicker(), ChoicePickerElement, DialogPickerConfig, DialogPickerOption, buildCameraPicker(), buildGameModePicker(), mainMenuActions() (+2 more)

### Community 74 - "shooting.test cluster"

Cohesion: 0.23
Nodes (12): clearReviveMarkers(), createMarker(), disposeMarker(), draw(), getReviveMarkerIds(), Marker, markers, markerScale() (+4 more)

### Community 75 - "lineup-environment cluster"

Cohesion: 0.18
Nodes (11): coverMat, createArmorPickupMesh(), panelGeo, panelMat, plateGeo, ridgeGeo, ridgeMat, rimGeo (+3 more)

### Community 76 - "ref_bun cluster"

Cohesion: 0.18
Nodes (13): BuildingParts, BuildingSpec, BombSiteDef, GroundRect, MapStyle, MapTheme, PitDef, PropKind (+5 more)

### Community 77 - "Session cluster"

Cohesion: 0.21
Nodes (13): getProfile(), button(), clampInt(), defaultScoreFor(), fallbackConfig(), input(), numInput(), playerName() (+5 more)

### Community 78 - "revive-markers cluster"

Cohesion: 0.15
Nodes (9): Dual, DualPistol, f, Flash, InstallOptions, makeDual(), make(), makeFlash() (+1 more)

### Community 79 - "audio cluster"

Cohesion: 0.18
Nodes (12): registerMenuHooks(), registerTabHandler(), ACTION_IDS, ensureLoaded(), multiplayerMenuActions(), MultiplayerModule, openMultiplayer(), run() (+4 more)

### Community 80 - "maps/definitions cluster"

Cohesion: 0.25
Nodes (12): mountMenuStage(), eventKeyName(), getActiveShell(), isTypingTarget(), MENU_TABS, normalizeKey(), onKeyDown(), overlayHidden() (+4 more)

### Community 81 - "lineup-slots cluster"

Cohesion: 0.14
Nodes (8): Entry, parseNet(), PeerData, PeerEntry, PHASES, QueuedSignal, Signal, SIGNAL_TYPES

### Community 82 - "el cluster"

Cohesion: 0.21
Nodes (10): audioCtx, clamp(), getNoiseBuffer(), GunshotOptions, outputNode(), playGunshot(), noise(), setPannerPosition() (+2 more)

### Community 83 - "collision cluster"

Cohesion: 0.35
Nodes (3): el(), SettingsPanelElement, show()

### Community 84 - "DOWNTOWN cluster"

Cohesion: 0.26
Nodes (12): breathHintEl, forceScopeOff(), getScopeSway(), isScopedWeapon(), MaterialState, originalMaterialState, overlayEl, ScopeSway (+4 more)

### Community 85 - "shell cluster"

Cohesion: 0.26
Nodes (10): buildTextures(), createEnemyMaterials(), EnemyMaterials, EnemyTextures, getTextures(), makeCanvas(), makeTexture(), smooth() (+2 more)

### Community 86 - "ui/scope cluster"

Cohesion: 0.27
Nodes (10): LOW_HEALTH_FRACTION, bloodAmount(), desaturation(), updateVitalsHud(), apply(), getCanvas(), isLocalDownedVisual(), resetVitalsEffects() (+2 more)

### Community 87 - "materials cluster"

Cohesion: 0.25
Nodes (9): Avatar, PlayerUpdateResult, LocalAvatar, TraversalKind, bump(), smooth(), KINDS, traversalCameraOffset() (+1 more)

### Community 88 - "LobbyState cluster"

Cohesion: 0.36
Nodes (10): updateAvatars(), applyDownedPose(), applyRevivePose(), blendLeg(), blendQuat(), DOWNED_ROLL, eulerTmp, leanTorso() (+2 more)

### Community 89 - "LOW_HEALTH_FRACTION cluster"

Cohesion: 0.36
Nodes (9): getRecoilKick(), getSpreadScale(), getViewAngles(), kickScale(), patternFor(), recordShot(), resetRecoil(), updateRecoil() (+1 more)

### Community 90 - "session-host.test cluster"

Cohesion: 0.31
Nodes (8): FIREARM_CATALOG, FIREARM_CATEGORIES, FIREARM_KEYS, FirearmEntry, WEAPON_INTERACT_RANGE, WEAPON_WALKOVER_HEIGHT, WEAPON_WALKOVER_RADIUS, FiringHand

### Community 91 - "armIK cluster"

Cohesion: 0.29
Nodes (10): killEnemy(), boot(), localX(), shinPts(), makeBody(), makeJoint(), ownerBody(), removeCorpse() (+2 more)

### Community 92 - "loadout-preview cluster"

Cohesion: 0.31
Nodes (5): ArmorMeterElement, flashArmorMeterBreak(), getMeter(), SEGMENTS, setArmorMeter()

### Community 93 - "armor-pickups cluster"

Cohesion: 0.43
Nodes (6): centroid(), getBombSites(), clamp(), site(), MapDefinition, BOMB_SITE_RADIUS

### Community 94 - "Avatar cluster"

Cohesion: 0.32
Nodes (7): makeBuilding(), pushWall(), wallAlong(), segmentsBetween(), windowRanges(), pitRails(), rail()

### Community 95 - "lanUrls cluster"

Cohesion: 0.29
Nodes (7): getCorpseDebug(), f, FakeMaterial, makeRig(), material(), Rig, run()

### Community 96 - "downed-pose cluster"

Cohesion: 0.29
Nodes (6): DOWN, lookQuat(), _m, UP, _x, _y

### Community 97 - "recoil cluster"

Cohesion: 0.29
Nodes (5): createLobbyLineup(), setLineupStageFactory(), cardFor(), cards(), FakeStage

### Community 100 - "killEnemy cluster"

Cohesion: 0.25
Nodes (7): categories, correctness, ignorePatterns, plugins, rules, typescript/no-explicit-any, $schema

### Community 101 - "armor-meter cluster"

Cohesion: 0.29
Nodes (3): freePort(), listing, start()

### Community 103 - "getCorpseDebug cluster"

Cohesion: 0.60
Nodes (4): ENEMY_COUNT, HALF, MAP_SIZE, WALL_H

### Community 104 - ".oxlintrc.json cluster"

Cohesion: 0.40
Nodes (4): JUNGLE, JUNGLE_PROPS, JUNGLE_WALLS, PropDef

### Community 105 - "scripts cluster"

Cohesion: 0.47
Nodes (5): action(), actionLabels(), labels(), fixtures, shell()

### Community 106 - "ref_node_child_process cluster"

Cohesion: 0.33
Nodes (3): PanelModule, QualityModule, StoreModule

### Community 107 - "glass.test cluster"

Cohesion: 0.60
Nodes (3): ENEMY_STEP_PANNER_RANGE, ENEMY_STEP_RANGE, enemyStepVolume()

### Community 108 - "shell.test cluster"

Cohesion: 0.40
Nodes (3): DOWNTOWN, BUILDING_FOOTPRINTS, Rect

### Community 110 - "HoldAction cluster"

Cohesion: 0.50
Nodes (4): Runtime-generated textures, Procedural character and weapon models, Static game assets, Synthesized audio

### Community 111 - "fakeLocalStorage cluster"

Cohesion: 0.67
Nodes (3): toggleWeaponHand(), getWeaponHandSide(), toggleWeaponHandSide()

### Community 113 - "footsteps cluster"

Cohesion: 0.50
Nodes (3): Multiplayer networking, PeerJS signalling, Shooty multiplayer

### Community 114 - "HoldActionPromptElement cluster"

Cohesion: 0.50
Nodes (4): Five arenas, First- and third-person cameras, Shooty, Solo arena combat

### Community 115 - "dependencies cluster"

Cohesion: 0.67
Nodes (3): Web Components UI, Game HUD, scope, menu and FPS counter, Shooty HTML game shell

## Knowledge Gaps

- **20 isolated node(s):** `Runtime-generated textures`, `Procedural character and weapon models`, `Synthesized audio`, `PeerJS signalling`, `Shooty multiplayer` (+15 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1031 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **19 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `bunker cluster` to `armor-plate cluster`, `Host cluster`, `setLampRing cluster`, `getWorldFirearmModel cluster`, `CameraMode cluster`, `toListenerSpace cluster`, `shatterGlassAt cluster`, `addHands cluster`, `lineup cluster`, `raycaster cluster`, `BOMB_ROUNDS cluster`, `CAMERA_MODES cluster`, `audio.test cluster`, `armor-viewmodel cluster`, `.constructor cluster`, `enemies cluster`, `pickSpawn cluster`, `updateGlass cluster`, `player cluster`, `client cluster`, `GAME_MODE_NAMES cluster`, `StageEnvironment cluster`, `GlassPane cluster`, `third-person-camera cluster`, `getSelectedMapKey cluster`, `setAvatarDowned cluster`, `animations cluster`, `AudioPosition cluster`, `EnemyUserData cluster`, `host-modes.test cluster`, `QualityName cluster`, `hit-reactions cluster`, `ui/hud cluster`, `LineupMember cluster`, `enemies cluster`, `.setLoadout cluster`, `package.json cluster`, `tsconfig.json cluster`, `GameState cluster`, `.send cluster`, `Client cluster`, `conn cluster`, `traversal-hands cluster`, `shooting.test cluster`, `lineup-environment cluster`, `revive-markers cluster`, `DOWNTOWN cluster`, `shell cluster`, `LobbyState cluster`, `lanUrls cluster`, `downed-pose cluster`, `scripts cluster`?**
  _High betweenness centrality (0.149) - this node is a cross-community bridge._
- **What connects `Runtime-generated textures`, `Procedural character and weapon models`, `Synthesized audio` to the rest of the system?**
  _20 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `bomb-sites cluster` be split into smaller, more focused modules?**
  _Cohesion score 0.051600573339703776 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `.clear cluster` to `bomb-sites cluster`, `finishWeaponHandSwitch cluster`, `armor-plate cluster`, `Host cluster`, `setLampRing cluster`, `getWorldFirearmModel cluster`, `shatterGlassAt cluster`, `addHands cluster`, `enemy cluster`, `lineup cluster`, `raycaster cluster`, `impacts cluster`, `raycaster cluster`, `BOMB_ROUNDS cluster`, `CAMERA_MODES cluster`, `EnemyUserData cluster`, `armor-viewmodel cluster`, `.constructor cluster`, `enemies cluster`, `updateGlass cluster`, `corpses cluster`, `player cluster`, `GAME_MODE_NAMES cluster`, `StageEnvironment cluster`, `GlassPane cluster`, `bunker cluster`, `matchmaking cluster`, `third-person-camera cluster`, `getSelectedMapKey cluster`, `setAvatarDowned cluster`, `animations cluster`, `AudioPosition cluster`, `EnemyUserData cluster`, `quality cluster`, `hit-reactions cluster`, `currentLoadout cluster`, `player-card cluster`, `hasTeam cluster`, `LineupMember cluster`, `emitter cluster`, `.setLoadout cluster`, `package.json cluster`, `tsconfig.json cluster`, `buildEnemyModel cluster`, `.send cluster`, `Client cluster`, `main cluster`, `session-lifecycle.test cluster`, `shooting.test cluster`, `lineup-environment cluster`, `revive-markers cluster`, `audio cluster`, `el cluster`, `materials cluster`, `LOW_HEALTH_FRACTION cluster`, `session-host.test cluster`, `armor-pickups cluster`, `lanUrls cluster`, `downed-pose cluster`, `recoil cluster`, `armor-meter cluster`, `getCorpseDebug cluster`, `.oxlintrc.json cluster`, `scripts cluster`, `ref_node_child_process cluster`, `glass.test cluster`, `shell.test cluster`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **Should `finishWeaponHandSwitch cluster` be split into smaller, more focused modules?**
  _Cohesion score 0.047058823529411764 - nodes in this community are weakly interconnected._
- **Why does `TeamId` connect `clearImpacts cluster` to `bomb-sites cluster`, `finishWeaponHandSwitch cluster`, `armor-plate cluster`, `Host cluster`, `getWorldFirearmModel cluster`, `addHands cluster`, `impacts cluster`, `raycaster cluster`, `CAMERA_MODES cluster`, `EnemyUserData cluster`, `.constructor cluster`, `enemies cluster`, `hideArmorViewmodel cluster`, `getAvatarList cluster`, `corpses cluster`, `buildHand cluster`, `EnemyUserData cluster`, `spatial cluster`, `materials cluster`?**
  _High betweenness centrality (0.063) - this node is a cross-community bridge._
- **Should `armor-plate cluster` be split into smaller, more focused modules?**
  _Cohesion score 0.07052631578947369 - nodes in this community are weakly interconnected._
