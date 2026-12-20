# Graph Report - game (2026-12-21)

## Corpus Check

- cluster-only mode — file stats not available

## Summary

- 3744 nodes · 11485 edges · 163 communities (128 shown, 35 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 433 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `dae158f6`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- downed.ts
- protocol.ts
- Host
- firearms.ts
- weapon-update.ts
- input.ts
- map.ts
- main.go
- multiplayer.ts
- loadout.ts
- enemy-ai.ts
- session.ts
- weapons/definitions.ts
- mp-game.ts
- weapon-drops.ts
- gameRoom
- player-update.ts
- lineup-avatar.ts
- matchmaking.ts
- Shooty
- impacts.ts
- third-person-avatar-pose.ts
- getWeaponMaterials
- validate.ts
- armor-viewmodel.ts
- .Message
- lobby-view.ts
- remote-players.ts
- round-hud.ts
- testing.T
- bomb.ts
- store.ts
- LineupStage
- traversal-pose.ts
- death-cam.ts
- enemy.ts
- ui/hud.ts
- ClientSession
- traversal.ts
- el
- systems/grenades.ts
- getGroundHeight
- spectate.ts
- armor.ts
- third-person-camera.ts
- client.test.ts
- shooting.ts
- models/weapons/customization.ts
- textures.ts
- weapons/grenades.ts
- FirearmKey
- maps.go
- VoiceChat
- lineup-stage.ts
- quality.ts
- grenade-effects.ts
- player-vitals.ts
- corpses.ts
- glass.ts
- hit-reactions.ts
- menu-stage.ts
- MenuStage
- pings.ts
- multiplayer.test.ts
- lineup.test.ts
- player-card.ts
- package.json
- game-flow.ts
- shell.ts
- maps/definitions.ts
- inventory.ts
- Client
- settings-panel.ts
- lineup.ts
- downtown.ts
- state.ts
- buildEnvironment
- compilerOptions
- geometry.ts
- vitest
- drop_geometry.go
- enemies.ts
- geometry.go
- fakeLocalStorage
- viewmodel.ts
- vite.config.ts
- third-person-avatar.ts
- ui/hud.test.ts
- scene.ts
- player.ts
- ui/scope.ts
- execution-presentation.ts
- audio.ts
- maps/types.ts
- SettingsPanelElement
- execution-coordinator.ts
- makeBuilding
- corpses.test.ts
- touch-controls.ts
- materials.ts
- grenade-drops.ts
- loadout-window.ts
- Session
- loadout-panel.ts
- three
- vitals.go
- CharacterPanelElement
- downed-pose.ts
- scripts
- host-extra.test.ts
- enemy-rig.ts
- js/weapons/customization.ts
- RoomBrowserElement
- bomb-sites.ts
- killEnemy
- TraversalKind
- .oxlintrc.json
- newVoiceSocketHandler
- voice.ts
- lobby.go
- ToastElement
- grenade-physics.ts
- settings-panel.test.ts
- hold-action.ts
- FakeSocket
- loadout-stats.ts
- hold-action-prompt.ts
- settings/execution.ts
- Static game assets
- systems/execution.ts
- LobbyStatusElement
- icons.ts
- LineupAvatar
- MatchSearchElement
- conn
- validate.go
- Hello Kitty portrait
- Host server listener
- Strict TypeScript
- Vitest tests for new behavior and bug fixes
- Web Components UI
- Audio files
- Batman portrait
- Link portrait
- Morty portrait
- Pouria Vali portrait
- Rick portrait
- Soldier portrait
- Spider-Man portrait
- Character models
- Weapon models
- Texture files
- shooty/server
- lineup-pose.ts
- jungle.ts
- getWeaponSlot
- footsteps.ts
- downtown.test.ts
- ConnectionQualityElement
- character-collision.ts

## God Nodes (most connected - your core abstractions)

1. `vitest` - 153 edges
2. `three` - 133 edges
3. `Host` - 103 edges
4. `TeamId` - 54 edges
5. `gameRoom` - 52 edges
6. `bind()` - 51 edges
7. `updatePlayer()` - 46 edges
8. `game` - 45 edges
9. `Session` - 40 edges
10. `getGroundHeight()` - 40 edges

## Surprising Connections (you probably didn't know these)

- `Placeholder frontend assets file` --conceptually_related_to--> `Development Go multiplayer server` [AMBIGUOUS]
  server/assets/placeholder.txt → README.md
- `setup()` --calls--> `VoiceChat` [EXTRACTED]
  js/net/voice.test.ts → js/net/voice.ts
- `host()` --calls--> `Host` [EXTRACTED]
  js/net/camera-mode.test.ts → js/net/host.ts
- `room()` --calls--> `Host` [EXTRACTED]
  js/net/host-bots.test.ts → js/net/host.ts
- `makeHost()` --calls--> `Host` [EXTRACTED]
  js/net/host-extra.test.ts → js/net/host.ts

## Import Cycles

- 2-file cycle: `js/systems/traversal-path.ts -> js/systems/traversal.ts -> js/systems/traversal-path.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/input.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/shooting.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/net/remote-players.ts -> js/systems/execution-coordinator.ts -> js/net/remote-players.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/weapon-inspect.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/systems/pings.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/ads.ts`
- 3-file cycle: `js/entities/glass.ts -> js/world/collision.ts -> js/world/map.ts -> js/entities/glass.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/weapon-drops.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/systems/grenades.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/systems/shooting.ts -> js/systems/mp-game.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/pings.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/downed.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/downed.ts`

## Hyperedges (group relationships)

- **Multiplayer session flow** — multiplayer_lobby_flow, multiplayer_room_owner, multiplayer_bots, multiplayer_quick_match [INFERRED 0.75]

## Communities (163 total, 35 thin omitted)

### Community 0 - "downed.ts"

Cohesion: 0.11
Nodes (35): playTone(), setAvatarDowned(), syncBombHoldAction(), bindDowned(), bleedLeft(), canActLocally(), collectReviveMarkers(), DownedPlayer (+27 more)

### Community 1 - "protocol.ts"

Cohesion: 0.06
Nodes (64): LogConn, pose, SITES, pose, room(), HoldAction, HostConn, HostOptions (+56 more)

### Community 2 - "Host"

Cohesion: 0.07
Nodes (7): Host, otherTeam(), ClientMsg, TeamId, RosterEntry, ReviveCandidate, ReviveViewer

### Community 3 - "firearms.ts"

Cohesion: 0.14
Nodes (46): addHands(), at(), ball(), cyl(), rbox(), UP, buildAK47(), addBox() (+38 more)

### Community 4 - "weapon-update.ts"

Cohesion: 0.07
Nodes (54): updateReviveHands(), updateSlideLegs(), updateTraversalHands(), getDualPistols(), finishWeaponHandSwitch(), getWeaponRestPosition(), poseKnifeHands(), setActiveWeaponModel() (+46 more)

### Community 5 - "input.ts"

Cohesion: 0.15
Nodes (34): createMagAmmo(), createWeaponState(), game, getEquippedWeapon(), getAds(), HIP_FOV, supportsAds(), updateAds() (+26 more)

### Community 6 - "map.ts"

Cohesion: 0.04
Nodes (64): LampFixture, LAMPS, pointLights, setLampRing(), sun, SUN_DIR, clearGlass(), setArenaHalf() (+56 more)

### Community 8 - "multiplayer.ts"

Cohesion: 0.07
Nodes (47): CAMERA_MODES, getVoiceChat(), leaveMultiplayer(), startRoomVoice(), stopRoomVoice(), backToLobby(), buildOverlays(), CAMERA_DESCRIPTIONS (+39 more)

### Community 9 - "loadout.ts"

Cohesion: 0.20
Nodes (17): parseLoadout(), isWeaponCustomization(), isGrenadeKind(), isKitKey(), KIT_KEYS, KITS, DEFAULT_LOADOUT, defaultLoadoutForKit() (+9 more)

### Community 10 - "enemy-ai.ts"

Cohesion: 0.08
Nodes (36): selectWorldPistolMuzzle(), animateWalk(), armIK(), AXIS_X, AXIS_Y, canSeePlayer(), clamp1(), damagePlayer() (+28 more)

### Community 11 - "session.ts"

Cohesion: 0.10
Nodes (20): isCameraMode(), isGameMode(), LobbyState, RoomConfig, WeaponPose, createRoom(), config, FakeSocket (+12 more)

### Community 12 - "weapons/definitions.ts"

Cohesion: 0.13
Nodes (25): AudioPosition, SoundBank, SoundCue, sounds, calls, ar, FIREARM_CATALOG, FIREARM_CATEGORIES (+17 more)

### Community 13 - "mp-game.ts"

Cohesion: 0.08
Nodes (43): getWeaponHandScale(), avatarDamaged(), getAvatarPosition(), getAvatarTeam(), onStoreChange(), getGrenadeView(), spawnRemoteGrenade(), aimDirection (+35 more)

### Community 14 - "weapon-drops.ts"

Cohesion: 0.07
Nodes (42): addSoloDrop(), aimAtDrop(), applyArrivalAnim(), arm, axis, canSeeDrop(), contactEnd(), contactVel (+34 more)

### Community 15 - "gameRoom"

Cohesion: 0.12
Nodes (17): gameMember, gameRoom, gameRound, grenadeDrop, holdAction, voiceMember, weaponDrop, weaponInventory (+9 more)

### Community 16 - "player-update.ts"

Cohesion: 0.08
Nodes (45): shatterGlassAt(), toggleWeaponHand(), getWeaponHandSide(), toggleWeaponHandSide(), DOWNED_SPEED_MUL, getAvatarColliders(), isHoldActionActive(), accelerateToward() (+37 more)

### Community 17 - "lineup-avatar.ts"

Cohesion: 0.05
Nodes (39): ASSAULT_DIR, ASSAULT_GRIP, ASSAULT_TOP, AvatarPose, AvatarState, _basis, _bx, _by (+31 more)

### Community 18 - "matchmaking.ts"

Cohesion: 0.09
Nodes (18): defaultDeps, findMatch(), fail(), poll(), settle(), status(), MatchmakingDeps, MatchmakingStatus (+10 more)

### Community 19 - "Shooty"

Cohesion: 0.04
Nodes (47): game-fps-counter element (hidden by default), game-hud element, game-menu element (id msg), Shooty game page (index.html), game-scope element, js/main.ts module entry point, assets/styles.css stylesheet, touch-controls element (+39 more)

### Community 20 - "impacts.ts"

Cohesion: 0.08
Nodes (40): acquireParticle(), addDecal(), Decal, DECAL_CAP, DECAL_FADE, DECAL_LIFE, decalQuat, decalRoll (+32 more)

### Community 21 - "third-person-avatar-pose.ts"

Cohesion: 0.05
Nodes (49): PRONE_BODY_ANGLE, PRONE_BODY_LIFT, AIR_FALL_EXT_L, AIR_FALL_EXT_R, AIR_FALL_L, AIR_FALL_R, AIR_RISE_L, AIR_RISE_R (+41 more)

### Community 22 - "getWeaponMaterials"

Cohesion: 0.06
Nodes (47): addBatmanGauntlet(), buildHand(), buildWeaponPalm(), areReviveHandsVisible(), bomb, buildArm(), buildHand(), dark (+39 more)

### Community 23 - "validate.ts"

Cohesion: 0.17
Nodes (36): cleanName(), isFirearmKey(), isHoldActionKind(), isRecord(), isRoundEndReason(), isRoundPhase(), isVisibility(), isWeaponKey() (+28 more)

### Community 24 - "armor-viewmodel.ts"

Cohesion: 0.06
Nodes (39): bone(), buildHand(), _dir, _f, FINGER_LEN, _g, _gf, _gp (+31 more)

### Community 25 - ".Message"

Cohesion: 0.10
Nodes (11): fakeGameSocket, gameSocket, RoomListing, GameError(), newVoiceToken(), roomError(), sanitizeRoom(), writeJSON() (+3 more)

### Community 26 - "lobby-view.ts"

Cohesion: 0.12
Nodes (32): LOBBY_COUNTDOWN_MS, RoomListing, CAMERA_LABELS, errText(), formatClock(), formatElapsed(), goalText(), modeOf() (+24 more)

### Community 27 - "remote-players.ts"

Cohesion: 0.09
Nodes (44): scene, getEnemyRenderResources(), setEnemyHitFlash(), TEAM_COLORS, advanceTraversal(), applyAvatarStyle(), Avatar, avatars (+36 more)

### Community 28 - "round-hud.ts"

Cohesion: 0.09
Nodes (30): GameMode, PlayerInfo, RoundState, BombBinding, SessionOptions, RoundEventDetail, aliveCounts(), bombView() (+22 more)

### Community 29 - "testing.T"

Cohesion: 0.09
Nodes (35): GameRooms, executionPose(), TestExecutionAuthority(), NewGameRooms(), sendGame(), TestGameRoomCreateJoinAndOwnerTransfer(), TestGameRoomLobbyControls(), TestGameRoomRejectsDuplicateIdentity() (+27 more)

### Community 30 - "bomb.ts"

Cohesion: 0.13
Nodes (26): beepInterval(), bindBombHold(), bombDisposables, bombHoldCandidate(), BombHoldState, buildBomb(), buildSite(), clearBomb() (+18 more)

### Community 31 - "store.ts"

Cohesion: 0.07
Nodes (42): CameraMode, SKIN_KEYS, SKINS, DB_NAME, DEFAULT_EMBLEM, defaultPrefs(), defaultProfile(), emit() (+34 more)

### Community 32 - "LineupStage"

Cohesion: 0.15
Nodes (3): StageEnvironment, SlotLayout, LineupStage

### Community 33 - "traversal-pose.ts"

Cohesion: 0.07
Nodes (35): EnemyUserData, applyTraversalPose(), blendLeg(), blendQuat(), clearRoll(), CLIMB_KEYS, eulerTmp, gripLedge() (+27 more)

### Community 34 - "death-cam.ts"

Cohesion: 0.18
Nodes (15): awayDir, isDeathCamActive(), lookAt, Phase, setKillerLabel(), smooth(), startDeathCam(), startPos (+7 more)

### Community 35 - "enemy.ts"

Cohesion: 0.10
Nodes (29): buildEnemyModel(), add(), hAdd(), makeArm(), makeLeg(), disposeEnemyModel(), EnemyRenderResources, EnemyUserData (+21 more)

### Community 36 - "ui/hud.ts"

Cohesion: 0.06
Nodes (50): boot(), booted, calls, TEAM_NAMES, initStore(), ammoEl, armorBreakEl, crosshairEl (+42 more)

### Community 38 - "traversal.ts"

Cohesion: 0.09
Nodes (33): ENEMY_COUNT, HALF, MAP_SIZE, WALL_H, PlayerState, BODY_SAMPLES, bodyTopAt(), clamp01() (+25 more)

### Community 39 - "el"

Cohesion: 0.16
Nodes (32): getPrefs(), updatePrefs(), el(), backToMainMenu(), buildCameraPicker(), buildGameModePicker(), buildVoicePanel(), button() (+24 more)

### Community 40 - "systems/grenades.ts"

Cohesion: 0.08
Nodes (36): toListenerSpace(), fixtures, raycaster, glassTargets, blindLocalPlayer(), createGrenadeMesh(), popFlash(), spawnExplosion() (+28 more)

### Community 41 - "getGroundHeight"

Cohesion: 0.12
Nodes (33): findSpawnSpot(), ok(), pickSpawn(), spotIsClear(), getWeaponDropPositionAt(), blocksWorldMove(), collidesWithWall(), wallPenetration() (+25 more)

### Community 42 - "spectate.ts"

Cohesion: 0.13
Nodes (27): FirstPersonView, candidates(), cycleSpectateTarget(), desired, getSpectateTargetId(), lookAt, lookMatrix, nextSpectateTarget() (+19 more)

### Community 43 - "armor.ts"

Cohesion: 0.13
Nodes (24): hideArmorViewmodel(), ARMOR_USE_TIME, ArmorPickup, canUseArmorPlate(), collectPickup(), cue, finishArmorUse(), getArmorLower() (+16 more)

### Community 44 - "third-person-camera.ts"

Cohesion: 0.10
Nodes (23): adsSpring, approach(), boom, castDir, castFraction(), desired, forward, getThirdPersonCameraCloseness() (+15 more)

### Community 46 - "shooting.ts"

Cohesion: 0.08
Nodes (45): castImpactRay(), getImpactTargets(), damageGlass(), DualPistol, mpRegisterHit(), mpReportShot(), getRecoilKick(), getSpreadScale() (+37 more)

### Community 47 - "models/weapons/customization.ts"

Cohesion: 0.19
Nodes (7): decorateWeapon(), Mounts, MOUNTS, named(), gunsmithExtent(), LoadoutWeaponPreviewElement, webglAvailable()

### Community 48 - "textures.ts"

Cohesion: 0.16
Nodes (23): getQuality(), buildMaps(), canvasOf(), clamp01(), fbm(), makeBrickTexture(), makeCheckerTexture(), makeConcreteFloorMaps() (+15 more)

### Community 49 - "weapons/grenades.ts"

Cohesion: 0.15
Nodes (14): createGrenadeCounts(), FLASH_MAX_BLIND, FLASH_RADIUS, GRENADE_GRAVITY, GRENADE_KINDS, GRENADE_MAX_SPEED, GRENADE_THROW_SPEED, GrenadeCounts (+6 more)

### Community 50 - "FirearmKey"

Cohesion: 0.14
Nodes (15): GameState, currentLoadout(), buildGrenadeIcon(), buildKitIcon(), KIT_ICON_PATHS, Inspect, LoadoutPanelElement, storeState (+7 more)

### Community 51 - "maps.go"

Cohesion: 0.21
Nodes (8): MapDefinition, mapProp, mapRail, mapRamp, mapRect, mapSlab, mapSpawn, spawnSpot

### Community 52 - "VoiceChat"

Cohesion: 0.15
Nodes (3): VoiceAudio, VoiceChat, libopus-wasm

### Community 53 - "lineup-stage.ts"

Cohesion: 0.15
Nodes (22): assignSlots(), assignTeamSlots(), layoutSlots(), MAX_VISIBLE_SLOTS, SEAT_ORDER, slotEntrySide(), SlotMember, SlotPosition (+14 more)

### Community 54 - "quality.ts"

Cohesion: 0.15
Nodes (22): applyQuality(), applyStoredQuality(), applySun(), FPS_KEY, getQualityName(), isBoolean(), isFpsShown(), isQualityName() (+14 more)

### Community 55 - "grenade-effects.ts"

Cohesion: 0.12
Nodes (23): Blast, blasts, canBodyGeo, clearGrenadeEffects(), cloudDensity(), clouds, fireballGeo, getBlindAmount() (+15 more)

### Community 56 - "player-vitals.ts"

Cohesion: 0.10
Nodes (31): DOWNED_MAX_HIT, LOW_HEALTH_FRACTION, MAX_ARMOR_HP, MAX_HP, PLATE_ARMOR, REGEN_DELAY_MS, REGEN_PER_SEC, clamp() (+23 more)

### Community 57 - "corpses.ts"

Cohesion: 0.08
Nodes (32): applyImpulse(), AXES, Body, collideGround(), collidePair(), collideWalls(), ContactPoint, Corpse (+24 more)

### Community 58 - "glass.ts"

Cohesion: 0.09
Nodes (25): addShard(), blastGlass(), buildFragments(), createGlassPane(), GLASS_GRAVITY, GlassPane, makeShardMaterial(), paneMat (+17 more)

### Community 59 - "hit-reactions.ts"

Cohesion: 0.11
Nodes (23): Applied, applyDip(), applyHitReaction(), applyRotation(), _axis, Channel, channel(), classify() (+15 more)

### Community 60 - "menu-stage.ts"

Cohesion: 0.08
Nodes (25): renderer, createUpdateHandler(), animate(), clock, f, fpsEl, fpsSince, f (+17 more)

### Community 61 - "MenuStage"

Cohesion: 0.13
Nodes (4): MenuStage, MenuStageElement, placePlate(), webglLikelyAvailable()

### Community 62 - "pings.ts"

Cohesion: 0.08
Nodes (32): PingTarget, getAvatar(), getAvatarHitMeshes(), getAvatarList(), getMpRound(), isFriendlyTeam(), sendMultiplayerPing(), acceptPing() (+24 more)

### Community 63 - "multiplayer.test.ts"

Cohesion: 0.15
Nodes (10): act(), enterLobby(), hooks, hud, lineupState, press(), shellState, store (+2 more)

### Community 64 - "lineup.test.ts"

Cohesion: 0.29
Nodes (5): createLobbyLineup(), setLineupStageFactory(), cardFor(), cards(), FakeStage

### Community 65 - "player-card.ts"

Cohesion: 0.11
Nodes (15): buildEmblem(), closeDialog(), EMBLEM_IDS, EmblemId, EMBLEMS, EmblemShape, isEmblemId(), NAME_MAX (+7 more)

### Community 66 - "package.json"

Cohesion: 0.10
Nodes (27): dependencies, dexie@^4.4.7, libopus-wasm@^0.5.1, three@0.160.0, devDependencies, fake-indexeddb@^6.2.9, jsdom@^31.0.1, @types/bun@^1.4.5 (+19 more)

### Community 67 - "game-flow.ts"

Cohesion: 0.12
Nodes (34): clearImpacts(), hideSlideLegs(), resetArmor(), setPlateAppliedHandler(), clearCorpses(), resetDeathCam(), cancelExecutionPresentation(), clearLocalExecution() (+26 more)

### Community 68 - "shell.ts"

Cohesion: 0.09
Nodes (23): MenuStageMode, el(), eventKeyName(), getActiveShell(), isTypingTarget(), MENU_TABS, menuScale(), MenuShell (+15 more)

### Community 69 - "maps/definitions.ts"

Cohesion: 0.19
Nodes (12): DEFAULT_MAP, isMapKey(), MAP_KEYS, MAPS, getSelectedMapKey(), setSelectedMap(), MapKey, buildDialogPicker() (+4 more)

### Community 70 - "inventory.ts"

Cohesion: 0.31
Nodes (10): canTargetDrop(), defaultDropPosition(), getPoseEyeY(), drop, pose, getDualPistolHand(), WEAPON_INTERACT_RANGE, WEAPON_WALKOVER_HEIGHT (+2 more)

### Community 71 - "Client"

Cohesion: 0.14
Nodes (9): Client, probe(), newPlayerId(), Emitter, Events, NET_TIMEOUT_MS, NetError, websocketUrl() (+1 more)

### Community 72 - "settings-panel.ts"

Cohesion: 0.11
Nodes (20): QUALITY_NAMES, QUALITY_PRESETS, QualityName, QualityPreset, Keybind, KEYBIND_GROUPS, KeybindGroup, CATEGORY_INFO (+12 more)

### Community 73 - "lineup.ts"

Cohesion: 0.13
Nodes (15): LineupStageFactory, lineupTeam(), LobbyLineup, LobbyLineupElement, placePlate(), createMemberPlate(), createOpenPlate(), createSilhouette() (+7 more)

### Community 74 - "downtown.ts"

Cohesion: 0.10
Nodes (19): BUILDING_A, BUILDING_B, BUILDING_C, BUILDING_D, BUILDING_E, BUILDINGS, DoorSpec, DOWNTOWN_PITS (+11 more)

### Community 75 - "state.ts"

Cohesion: 0.27
Nodes (11): applyStoredLoadout(), initialLoadout, setKit(), storedLoadout(), WeaponState, getLoadout(), setLoadout(), KNIFE_SWING_TIME (+3 more)

### Community 76 - "buildEnvironment"

Cohesion: 0.20
Nodes (11): buildEnvironment(), accent(), box(), buildEnvMap(), crate(), keep(), line(), mesh() (+3 more)

### Community 77 - "compilerOptions"

Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, esModuleInterop, isolatedModules, lib, module, moduleResolution, noEmit (+11 more)

### Community 78 - "geometry.ts"

Cohesion: 0.20
Nodes (9): BUNKER, BUNKER_INTERIOR, COURTYARD, COURTYARD_INTERIOR, FOUNDRY, FOUNDRY_INTERIOR, border(), lowWall() (+1 more)

### Community 79 - "vitest"

Cohesion: 0.11
Nodes (8): base, host(), GameFpsCounterElement, GameHudElement, loaded, GameMenuElement, GameScopeElement, vitest

### Community 80 - "drop_geometry.go"

Cohesion: 0.64
Nodes (7): dropPosition, pose, canTargetDrop(), defaultDropPosition(), poseEyeY(), TestDropGeometry(), walkingOverDrop()

### Community 81 - "enemies.ts"

Cohesion: 0.15
Nodes (14): createEnemy(), enemies, ENEMY_ARMOR, SPAWN_DISTANCES, spawnEnemies(), SpawnSpot, displayHeldFirearm, world (+6 more)

### Community 82 - "geometry.go"

Cohesion: 0.23
Nodes (10): geometryBox, geometryCylinder, ramp, rect, roomGeometry, slab, wall, subtractRect() (+2 more)

### Community 84 - "viewmodel.ts"

Cohesion: 0.12
Nodes (20): addHandDetails(), buildKnife(), buildKnifeViewmodel(), poseHands(), poseSleeve(), toModel(), LEFT_ROTATION, UP (+12 more)

### Community 85 - "vite.config.ts"

Cohesion: 0.08
Nodes (22): entry(), args, root, windows, isTestFile(), buildGo(), isGoSource(), launch() (+14 more)

### Community 86 - "third-person-avatar.ts"

Cohesion: 0.12
Nodes (24): movementState, f, aimTmp, bodyAim, expK(), getThirdPersonAvatarState(), ledgeScratch, getAvatar() (+16 more)

### Community 87 - "ui/hud.test.ts"

Cohesion: 0.47
Nodes (5): action(), actionLabels(), labels(), fixtures, shell()

### Community 88 - "scene.ts"

Cohesion: 0.13
Nodes (18): _inverse, _offset, SpatialSource, camera, FOG_COLOR, setup, clearReviveMarkers(), createMarker() (+10 more)

### Community 89 - "player.ts"

Cohesion: 0.11
Nodes (20): player, startPlant(), setLocalDownedFlag(), beginHoldAction(), registerHoldActionProvider(), resetHoldActions(), setHoldActionSender(), f (+12 more)

### Community 90 - "ui/scope.ts"

Cohesion: 0.20
Nodes (15): gunGroup, breathHintEl, forceScopeOff(), getScopeSway(), isScopedWeapon(), MaterialState, originalMaterialState, overlayEl (+7 more)

### Community 91 - "execution-presentation.ts"

Cohesion: 0.15
Nodes (20): ARM, applyExecutionPistol(), applyExecutionPose(), applyNeckSnapGrip(), applySlitThroatGrip(), head(), arm(), euler (+12 more)

### Community 92 - "audio.ts"

Cohesion: 0.20
Nodes (11): audioCtx, clamp(), getNoiseBuffer(), GunshotOptions, outputNode(), playGunshot(), noise(), playNoise() (+3 more)

### Community 93 - "maps/types.ts"

Cohesion: 0.18
Nodes (13): BuildingParts, BuildingSpec, BombSiteDef, GroundRect, MapStyle, MapTheme, PitDef, PropKind (+5 more)

### Community 94 - "SettingsPanelElement"

Cohesion: 0.35
Nodes (3): el(), SettingsPanelElement, show()

### Community 95 - "execution-coordinator.ts"

Cohesion: 0.11
Nodes (40): updateGlass(), updateArmor(), updateCorpses(), isDeathCamComplete(), ActiveExecution, Actor, actor(), advance() (+32 more)

### Community 96 - "makeBuilding"

Cohesion: 0.32
Nodes (7): makeBuilding(), pushWall(), wallAlong(), segmentsBetween(), windowRanges(), pitRails(), rail()

### Community 97 - "corpses.test.ts"

Cohesion: 0.29
Nodes (7): getCorpseDebug(), f, FakeMaterial, makeRig(), material(), Rig, run()

### Community 98 - "touch-controls.ts"

Cohesion: 0.20
Nodes (7): expireStaleBombAction(), getActiveHoldAction(), queueTouchSniperShot(), actions, icons, TouchControls, update()

### Community 99 - "materials.ts"

Cohesion: 0.26
Nodes (10): buildTextures(), createEnemyMaterials(), EnemyMaterials, EnemyTextures, getTextures(), makeCanvas(), makeTexture(), smooth() (+2 more)

### Community 100 - "grenade-drops.ts"

Cohesion: 0.29
Nodes (11): clearGrenadeDrops(), drops, hasGrenadeSwapTarget(), interactGrenadeDrop(), nearby(), setGrenadePickupSender(), swapTarget(), syncGrenadeDrops() (+3 more)

### Community 101 - "loadout-window.ts"

Cohesion: 0.37
Nodes (10): consumeLoadoutUnlock(), isLoadoutPickerOpen(), isLoadoutWindowOpen(), openRespawnLoadout(), startLoadoutWindow(), stopLoadoutWindow(), tickLoadoutWindow(), exitGameControl() (+2 more)

### Community 102 - "Session"

Cohesion: 0.10
Nodes (3): MatchSearch, Session, Binding

### Community 103 - "loadout-panel.ts"

Cohesion: 0.19
Nodes (14): buildLoadoutPanel(), choiceName(), closeDialog(), closeLoadoutDialog(), el(), LoadoutSlot, LoadoutSummaryElement, weapon() (+6 more)

### Community 104 - "three"

Cohesion: 0.14
Nodes (13): coverMat, createArmorPickupMesh(), panelGeo, panelMat, plateGeo, ridgeGeo, ridgeMat, rimGeo (+5 more)

### Community 105 - "vitals.go"

Cohesion: 0.38
Nodes (8): damageResult, vitals, applyDamage(), applyDownedDamage(), applyPlate(), finiteDamage(), regenerate(), TestVitals()

### Community 107 - "downed-pose.ts"

Cohesion: 0.40
Nodes (9): applyDownedPose(), applyRevivePose(), blendLeg(), blendQuat(), DOWNED_ROLL, eulerTmp, leanTorso(), lerpTo() (+1 more)

### Community 108 - "scripts"

Cohesion: 0.20
Nodes (10): scripts, build, compile, compile:windows, dev, format, lint, start (+2 more)

### Community 109 - "host-extra.test.ts"

Cohesion: 0.09
Nodes (11): conn(), setup(), advance(), goLive(), join(), makeHost(), MockConn, pose (+3 more)

### Community 110 - "enemy-rig.ts"

Cohesion: 0.25
Nodes (7): DOWN, lookQuat(), _m, solveArm(), UP, _x, _y

### Community 111 - "js/weapons/customization.ts"

Cohesion: 0.19
Nodes (13): LEGACY_CAMO_IDS, migrateLegacyCamos(), CAMO_KEYS, CamoDefinition, CamoKey, CAMOS, CUSTOMIZATION_OPTIONS, customizationMagazine() (+5 more)

### Community 113 - "bomb-sites.ts"

Cohesion: 0.43
Nodes (6): centroid(), getBombSites(), clamp(), site(), MapDefinition, BOMB_SITE_RADIUS

### Community 114 - "killEnemy"

Cohesion: 0.29
Nodes (10): killEnemy(), boot(), localX(), shinPts(), makeBody(), makeJoint(), ownerBody(), removeCorpse() (+2 more)

### Community 115 - "TraversalKind"

Cohesion: 0.27
Nodes (8): PlayerUpdateResult, LocalAvatar, TraversalKind, bump(), smooth(), KINDS, traversalCameraOffset(), TraversalViewOffset

### Community 116 - ".oxlintrc.json"

Cohesion: 0.25
Nodes (7): categories, correctness, ignorePatterns, plugins, rules, typescript/no-explicit-any, $schema

### Community 117 - "newVoiceSocketHandler"

Cohesion: 0.20
Nodes (4): testVoiceSocket, VoiceSocket, newVoiceSocketHandler(), websocketVoiceSocket

### Community 118 - "voice.ts"

Cohesion: 0.12
Nodes (8): Capture, MAX_VOICE_PACKET, Speaker, VoiceCapture, audio, setup(), Socket, VoiceMode

### Community 119 - "lobby.go"

Cohesion: 0.25
Nodes (12): lobbyState, playerInfo, roomConfig, roundState, BombSite, point, canStartLobby(), configOf() (+4 more)

### Community 121 - "grenade-physics.ts"

Cohesion: 0.26
Nodes (8): GRENADE_STEP, GrenadeBody, GrenadeWorld, simulateGrenade(), stepGrenade(), world, LiveGrenade, GRENADE_RADIUS

### Community 122 - "settings-panel.test.ts"

Cohesion: 0.33
Nodes (3): PanelModule, QualityModule, StoreModule

### Community 123 - "hold-action.ts"

Cohesion: 0.15
Nodes (13): REVIVE_TIME_MS, promptState(), ActiveHoldAction, getHoldActionCandidate(), getHoldActionProgress(), HOLD_ACTION_TIME_MS, HoldActionCandidate, HoldActionProvider (+5 more)

### Community 125 - "loadout-stats.ts"

Cohesion: 0.33
Nodes (9): computeRanges(), rawStats(), STAT_DEFINITIONS, StatDefinition, StatKey, statValueLabel(), WeaponStats, weaponStats() (+1 more)

### Community 126 - "hold-action-prompt.ts"

Cohesion: 0.27
Nodes (4): getHoldActionPrompt(), HoldActionPromptElement, HoldPromptState, HoldPromptTone

### Community 127 - "settings/execution.ts"

Cohesion: 0.40
Nodes (8): DEFAULT_EXECUTION_TYPE, EXECUTION_SETTING_KEY, EXECUTION_TYPES, ExecutionType, getExecutionType(), isExecutionType(), setExecutionType(), setSetting()

### Community 128 - "Static game assets"

Cohesion: 0.50
Nodes (4): Runtime-generated textures, Procedural character and weapon models, Static game assets, Synthesized audio

### Community 129 - "systems/execution.ts"

Cohesion: 0.36
Nodes (5): startSoloExecutionPresentation(), ExecutionPose, executionPositionValid(), mocks, trySoloExecution()

### Community 135 - "validate.go"

Cohesion: 0.22
Nodes (11): TestLoadoutValidation(), validCustomization(), validLoadout(), boundedNumber(), cleanName(), parsePose(), parseTeam(), parseView() (+3 more)

### Community 156 - "lineup-pose.ts"

Cohesion: 0.48
Nodes (5): LEG, angleDelta(), clamp1(), LegAngles, solveLeg()

### Community 157 - "jungle.ts"

Cohesion: 0.40
Nodes (4): JUNGLE, JUNGLE_PROPS, JUNGLE_WALLS, PropDef

### Community 159 - "footsteps.ts"

Cohesion: 0.60
Nodes (3): ENEMY_STEP_PANNER_RANGE, ENEMY_STEP_RANGE, enemyStepVolume()

### Community 160 - "downtown.test.ts"

Cohesion: 0.40
Nodes (3): DOWNTOWN, BUILDING_FOOTPRINTS, Rect

### Community 162 - "character-collision.ts"

Cohesion: 0.60
Nodes (3): blocksCharacterMove(), CharacterBody, body

## Ambiguous Edges - Review These

- `Development Go multiplayer server` → `Placeholder frontend assets file` [AMBIGUOUS]
  server/assets/placeholder.txt · relation: conceptually_related_to

## Knowledge Gaps

- **48 isolated node(s):** `shooty/server`, `Hello Kitty portrait`, `Hello Kitty (bangs) portrait`, `Host server listener`, `LAN multiplayer URLs` (+43 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1149 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **35 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `three` to `downed.ts`, `firearms.ts`, `weapon-update.ts`, `input.ts`, `map.ts`, `enemy-ai.ts`, `mp-game.ts`, `weapon-drops.ts`, `player-update.ts`, `lineup-avatar.ts`, `impacts.ts`, `third-person-avatar-pose.ts`, `getWeaponMaterials`, `armor-viewmodel.ts`, `remote-players.ts`, `bomb.ts`, `traversal-pose.ts`, `death-cam.ts`, `enemy.ts`, `ui/hud.ts`, `traversal.ts`, `systems/grenades.ts`, `getGroundHeight`, `spectate.ts`, `armor.ts`, `third-person-camera.ts`, `shooting.ts`, `models/weapons/customization.ts`, `textures.ts`, `lineup-stage.ts`, `quality.ts`, `grenade-effects.ts`, `corpses.ts`, `glass.ts`, `hit-reactions.ts`, `menu-stage.ts`, `pings.ts`, `package.json`, `game-flow.ts`, `state.ts`, `buildEnvironment`, `enemies.ts`, `viewmodel.ts`, `third-person-avatar.ts`, `ui/hud.test.ts`, `scene.ts`, `player.ts`, `ui/scope.ts`, `execution-presentation.ts`, `execution-coordinator.ts`, `corpses.test.ts`, `materials.ts`, `grenade-drops.ts`, `downed-pose.ts`, `enemy-rig.ts`, `TraversalKind`, `systems/execution.ts`?**
  _High betweenness centrality (0.106) - this node is a cross-community bridge._
- **What connects `shooty/server`, `Hello Kitty portrait`, `Hello Kitty (bangs) portrait` to the rest of the system?**
  _48 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `downed.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11219512195121951 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `vitest` to `downed.ts`, `protocol.ts`, `firearms.ts`, `weapon-update.ts`, `input.ts`, `multiplayer.ts`, `loadout.ts`, `session.ts`, `weapons/definitions.ts`, `mp-game.ts`, `weapon-drops.ts`, `player-update.ts`, `lineup-avatar.ts`, `matchmaking.ts`, `impacts.ts`, `validate.ts`, `lobby-view.ts`, `remote-players.ts`, `round-hud.ts`, `bomb.ts`, `store.ts`, `traversal-pose.ts`, `death-cam.ts`, `enemy.ts`, `ui/hud.ts`, `traversal.ts`, `systems/grenades.ts`, `getGroundHeight`, `spectate.ts`, `armor.ts`, `third-person-camera.ts`, `client.test.ts`, `shooting.ts`, `textures.ts`, `weapons/grenades.ts`, `FirearmKey`, `lineup-stage.ts`, `quality.ts`, `player-vitals.ts`, `glass.ts`, `hit-reactions.ts`, `menu-stage.ts`, `pings.ts`, `multiplayer.test.ts`, `lineup.test.ts`, `player-card.ts`, `package.json`, `game-flow.ts`, `shell.ts`, `maps/definitions.ts`, `inventory.ts`, `Client`, `state.ts`, `geometry.ts`, `enemies.ts`, `vite.config.ts`, `third-person-avatar.ts`, `ui/hud.test.ts`, `scene.ts`, `player.ts`, `ui/scope.ts`, `execution-presentation.ts`, `audio.ts`, `corpses.test.ts`, `grenade-drops.ts`, `loadout-window.ts`, `three`, `host-extra.test.ts`, `enemy-rig.ts`, `js/weapons/customization.ts`, `bomb-sites.ts`, `TraversalKind`, `voice.ts`, `grenade-physics.ts`, `settings-panel.test.ts`, `hold-action.ts`, `loadout-stats.ts`, `hold-action-prompt.ts`, `settings/execution.ts`, `systems/execution.ts`, `lineup-pose.ts`, `jungle.ts`, `footsteps.ts`, `downtown.test.ts`, `ConnectionQualityElement`, `character-collision.ts`?**
  _High betweenness centrality (0.089) - this node is a cross-community bridge._
- **Should `protocol.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05777345017851347 - nodes in this community are weakly interconnected._
- **Why does `Host` connect `Host` to `protocol.ts`, `session.ts`, `vitest`, `host-extra.test.ts`, `getWeaponSlot`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._

### Low-confidence Hints

_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Development Go multiplayer server` and `Placeholder frontend assets file`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
