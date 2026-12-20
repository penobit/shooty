# Graph Report - game (2026-12-21)

## Corpus Check

- 411 files · ~268,134 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: (none) 1, .lock 1)

## Summary

- 3614 nodes · 10923 edges · 133 communities (103 shown, 30 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 421 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `78bc4bf3`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- downed.ts
- protocol.ts
- third-person-aim.ts
- Weapon Materials
- Animations
- input.ts
- Map
- Loadout
- Multiplayer
- Loadout 2
- Enemy Ai
- multiplayer.test.ts
- Customization
- mp-game.ts
- Weapon Drops
- Weapons
- Movement Physics
- Lineup Avatar
- Session
- Readme
- Impacts
- Third Person Avatar Pose
- Revive Hands
- Validate
- Armor Viewmodel
- Game Rooms
- Lobby View
- Remote Players
- Round Hud
- Game Rooms Test
- loop.ts
- Store
- Lineup Stage
- Traversal Pose
- shell.ts
- multiplayer-loader.ts
- Hud
- Session
- Traversal
- MenuAction
- systems/grenades.ts
- Map 2
- Spectate
- armor-bar.ts
- Third Person Camera
- buildDialogPicker
- Third Person Aim
- Loadout Preview
- Textures
- voice.test.ts
- Loadout Panel
- Maps
- Voice
- Lineup Slots
- Quality
- FakeSocket
- Vitals
- Corpses
- Glass
- Hit Reactions
- Menu Stage
- Menu Stage 2
- Pings
- dependencies
- player-card.test.ts
- Player Card
- Package
- update.ts
- menu/types.ts
- Definitions
- Inventory
- Minimap
- Settings Panel
- Lineup
- Downtown
- Lineup Environment
- Tsconfig
- maps/types.ts
- Fps Counter
- models/weapons/customization.ts
- Geometry
- Compile Go
- View Mode
- weapon-update.test.ts
- scene.ts
- Audio
- Settings Panel 2
- Update
- Corpses.Test
- Materials
- touch-controls.ts
- loadout-panel.ts
- Multiplayer Loader
- Vitals 2
- Downed Pose
- Package 2
- Enemy Rig
- Room Browser
- Corpses 2
- Traversal View
- .Oxlintrc
- voice.ts
- Corpses 3
- Toast
- Settings Panel.Test
- Hold Action Prompt
- Package 3
- Readme 2
- Foundry
- Icons
- Enemy
- Host Modes.Test
- Hello Kitty
- Multiplayer 3
- Agents
- Agents 2
- Agents 3
- Readme 3
- Batman
- Link
- Morty
- Pouria Vali
- Rick
- Soldier
- Spider Man
- Readme 4
- Readme 5
- Readme 6
- Go
- ConnectionQualityElement

## God Nodes (most connected - your core abstractions)

1. `vitest` - 149 edges
2. `three` - 133 edges
3. `gameRoom` - 52 edges
4. `bind()` - 51 edges
5. `updatePlayer()` - 46 edges
6. `game` - 45 edges
7. `Session` - 42 edges
8. `getGroundHeight()` - 40 edges
9. `shoot()` - 40 edges
10. `player` - 40 edges

## Surprising Connections (you probably didn't know these)

- `Placeholder frontend assets file` --conceptually_related_to--> `Development Go multiplayer server` [AMBIGUOUS]
  server/assets/placeholder.txt → README.md
- `setup()` --calls--> `VoiceChat` [EXTRACTED]
  js/net/voice.test.ts → js/net/voice.ts
- `enterLobby()` --indirect_call--> `showToast()` [INFERRED]
  js/ui/multiplayer.ts → js/ui/toast.ts
- `WorldDrop` --references--> `DroppedWeapon` [EXTRACTED]
  js/systems/weapon-drops.ts → js/weapons/inventory.ts
- `Actor` --calls--> `getAvatar()` [EXTRACTED]
  js/systems/execution-coordinator.ts → js/net/remote-players.ts

## Import Cycles

- 2-file cycle: `js/net/remote-players.ts -> js/systems/execution-coordinator.ts -> js/net/remote-players.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/systems/pings.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/traversal-path.ts -> js/systems/traversal.ts -> js/systems/traversal-path.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/input.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/shooting.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/weapon-inspect.ts -> js/systems/input.ts`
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

## Communities (133 total, 30 thin omitted)

### Community 0 - "downed.ts"

Cohesion: 0.05
Nodes (82): BLEED_OUT_MS, HoldActionKind, PLANT_TIME_MS, REVIVE_TIME_MS, setAvatarDowned(), beepInterval(), bindBombHold(), bombDisposables (+74 more)

### Community 1 - "protocol.ts"

Cohesion: 0.08
Nodes (29): BOMB_FUSE_MS, BOMB_ROUNDS_TO_WIN, BombActionKind, BombSiteId, CAMERA_MODES, DEFAULT_GAME_MODE, DEFAULT_MAX_SCORE, DEFUSE_RANGE (+21 more)

### Community 2 - "third-person-aim.ts"

Cohesion: 0.15
Nodes (16): applyShotSpread(), computeThirdPersonShot(), euler, eyeScratch, FORWARD, getViewDirection(), liveShot, RayCaster (+8 more)

### Community 3 - "Weapon Materials"

Cohesion: 0.14
Nodes (44): addHands(), at(), ball(), cyl(), rbox(), UP, buildAK47(), addBox() (+36 more)

### Community 4 - "Animations"

Cohesion: 0.08
Nodes (49): updateReviveHands(), updateSlideLegs(), updateTraversalHands(), getDualPistols(), finishWeaponHandSwitch(), getWeaponRestPosition(), poseKnifeHands(), setActiveWeaponModel() (+41 more)

### Community 5 - "input.ts"

Cohesion: 0.08
Nodes (55): player, hideArmorViewmodel(), createWeaponState(), game, getEquippedWeapon(), initialLoadout, getAds(), HIP_FOV (+47 more)

### Community 6 - "Map"

Cohesion: 0.04
Nodes (66): LampFixture, LAMPS, pointLights, setLampRing(), sun, SUN_DIR, clearGlass(), setArenaHalf() (+58 more)

### Community 8 - "Multiplayer"

Cohesion: 0.07
Nodes (78): getLoadout(), getPrefs(), getProfile(), updatePrefs(), getVoiceChat(), el(), errText(), backToLobby() (+70 more)

### Community 9 - "Loadout 2"

Cohesion: 0.16
Nodes (22): currentLoadout(), loadoutWithKit(), FirearmCategory, isWeaponCustomization(), isGrenadeKind(), isKitKey(), KIT_KEYS, KitDefinition (+14 more)

### Community 10 - "Enemy Ai"

Cohesion: 0.06
Nodes (40): raycaster, animateWalk(), AXIS_X, AXIS_Y, canSeePlayer(), clamp1(), _dir, EnemyEye (+32 more)

### Community 11 - "multiplayer.test.ts"

Cohesion: 0.06
Nodes (30): LobbyState, RoomConfig, SessionEvents, WeaponPose, createRoom(), config, FakeSocket, lobby (+22 more)

### Community 12 - "Customization"

Cohesion: 0.14
Nodes (22): AudioPosition, ENEMY_STEP_PANNER_RANGE, ENEMY_STEP_RANGE, enemyStepVolume(), SoundBank, SoundCue, sounds, ar (+14 more)

### Community 13 - "mp-game.ts"

Cohesion: 0.07
Nodes (72): clearImpacts(), hideSlideLegs(), getWeaponHandScale(), START_PLATES, getAvatarPosition(), applyStoredLoadout(), createMagAmmo(), setKit() (+64 more)

### Community 14 - "Weapon Drops"

Cohesion: 0.08
Nodes (39): addSoloDrop(), aimAtDrop(), applyArrivalAnim(), arm, axis, canSeeDrop(), contactVel, drainAccumulator() (+31 more)

### Community 15 - "Weapons"

Cohesion: 0.12
Nodes (18): gameMember, gameRoom, gameRound, grenadeDrop, holdAction, voiceMember, weaponDrop, weaponInventory (+10 more)

### Community 16 - "Movement Physics"

Cohesion: 0.09
Nodes (39): getAvatarColliders(), accelerateToward(), AIR_ACCEL, airAccelerate(), applyFriction(), applyLanding(), COYOTE_TIME, createLandingState() (+31 more)

### Community 17 - "Lineup Avatar"

Cohesion: 0.04
Nodes (61): buildEnemyModel(), add(), hAdd(), makeArm(), makeLeg(), disposeEnemyModel(), EnemyRenderResources, EnemyUserData (+53 more)

### Community 18 - "Session"

Cohesion: 0.06
Nodes (16): defaultDeps, findMatch(), fail(), poll(), settle(), status(), MatchmakingStatus, MatchSearch (+8 more)

### Community 19 - "Readme"

Cohesion: 0.04
Nodes (47): game-fps-counter element (hidden by default), game-hud element, game-menu element (id msg), Shooty game page (index.html), game-scope element, js/main.ts module entry point, assets/styles.css stylesheet, touch-controls element (+39 more)

### Community 20 - "Impacts"

Cohesion: 0.08
Nodes (38): acquireParticle(), addDecal(), Decal, DECAL_CAP, DECAL_FADE, DECAL_LIFE, decalQuat, decalRoll (+30 more)

### Community 21 - "Third Person Avatar Pose"

Cohesion: 0.05
Nodes (47): AIR_FALL_EXT_L, AIR_FALL_EXT_R, AIR_FALL_L, AIR_FALL_R, AIR_RISE_L, AIR_RISE_R, airJoint(), dqTmp (+39 more)

### Community 22 - "Revive Hands"

Cohesion: 0.05
Nodes (58): addBatmanGauntlet(), addHandDetails(), buildHand(), AddHandsOptions, buildWeaponPalm(), handDetails, updateHandStyle(), areReviveHandsVisible() (+50 more)

### Community 23 - "Validate"

Cohesion: 0.15
Nodes (38): base, cleanName(), isFirearmKey(), isHoldActionKind(), isRecord(), isRoundEndReason(), isRoundPhase(), isVisibility() (+30 more)

### Community 24 - "Armor Viewmodel"

Cohesion: 0.06
Nodes (39): bone(), buildHand(), _dir, _f, FINGER_LEN, _g, _gf, _gp (+31 more)

### Community 25 - "Game Rooms"

Cohesion: 0.06
Nodes (21): fakeGameSocket, GameRooms, gameSocket, RoomListing, testVoiceSocket, VoiceSocket, GameError(), cleanName() (+13 more)

### Community 26 - "Lobby View"

Cohesion: 0.12
Nodes (31): BOMB_ROUNDS, GAME_MODE_NAMES, PlayerInfo, RoomListing, CAMERA_LABELS, formatClock(), formatElapsed(), goalText() (+23 more)

### Community 27 - "Remote Players"

Cohesion: 0.10
Nodes (41): getEnemyRenderResources(), setEnemyHitFlash(), selectWorldPistolMuzzle(), TEAM_COLORS, advanceTraversal(), applyAvatarStyle(), avatarDamaged(), avatars (+33 more)

### Community 28 - "Round Hud"

Cohesion: 0.08
Nodes (33): QuickMatchPrefs, CameraMode, DEFUSE_TIME_MS, GameMode, RoundEndReason, RoundState, MatchPrefs, BombBinding (+25 more)

### Community 29 - "Game Rooms Test"

Cohesion: 0.08
Nodes (40): executionPose(), TestExecutionAuthority(), NewGameRooms(), sendGame(), TestGameRoomCreateJoinAndOwnerTransfer(), TestGameRoomLobbyControls(), TestGameRoomRejectsDuplicateIdentity(), TestOwnerConfiguresAndKicks() (+32 more)

### Community 30 - "loop.ts"

Cohesion: 0.14
Nodes (9): renderer, createUpdateHandler(), animate(), clock, f, fpsEl, fpsSince, f (+1 more)

### Community 31 - "Store"

Cohesion: 0.05
Nodes (50): isCameraMode(), isGameMode(), DEFAULT_SKIN, SKIN_KEYS, SKINS, migrateLegacyCamos(), DB_NAME, DEFAULT_EMBLEM (+42 more)

### Community 32 - "Lineup Stage"

Cohesion: 0.15
Nodes (6): StageEnvironment, SlotLayout, slotPosition(), slotTeam(), slotYaw(), LineupStage

### Community 33 - "Traversal Pose"

Cohesion: 0.07
Nodes (35): EnemyUserData, applyTraversalPose(), blendLeg(), blendQuat(), clearRoll(), CLIMB_KEYS, eulerTmp, gripLedge() (+27 more)

### Community 34 - "shell.ts"

Cohesion: 0.20
Nodes (14): showCharacterMenu(), eventKeyName(), getActiveShell(), isTypingTarget(), MENU_TABS, menuScale(), normalizeKey(), onKeyDown() (+6 more)

### Community 35 - "multiplayer-loader.ts"

Cohesion: 0.17
Nodes (13): registerMenuHooks(), registerTabHandler(), ACTION_IDS, ensureLoaded(), multiplayerMenuActions(), MultiplayerModule, openMultiplayer(), prefetchMultiplayer() (+5 more)

### Community 36 - "Hud"

Cohesion: 0.09
Nodes (31): boot(), booted, getMultiplayerOpponents(), ammoEl, armorBreakEl, crosshairEl, dmgDirRoot, DmgMarker (+23 more)

### Community 37 - "Session"

Cohesion: 0.06
Nodes (16): probe(), ClientMsg, TeamId, Avatar, RosterEntry, ClientSession, SkinKey, PlayerProfile (+8 more)

### Community 38 - "Traversal"

Cohesion: 0.10
Nodes (30): PlayerState, BODY_SAMPLES, bodyTopAt(), clamp01(), CLIMB_MAX_HEIGHT, detectTraversal(), farEnd(), free() (+22 more)

### Community 39 - "MenuAction"

Cohesion: 0.33
Nodes (4): el(), MenuShell, MenuShellElement, MenuAction

### Community 40 - "systems/grenades.ts"

Cohesion: 0.04
Nodes (86): playNoise(), playTone(), toListenerSpace(), detonateBomb(), playDownedCue(), Blast, blasts, blindLocalPlayer() (+78 more)

### Community 41 - "Map 2"

Cohesion: 0.11
Nodes (37): ENEMY_ARMOR, findSpawnSpot(), SPAWN_DISTANCES, SpawnSpot, ok(), pickSpawn(), spotIsClear(), contactEnd() (+29 more)

### Community 42 - "Spectate"

Cohesion: 0.14
Nodes (26): FirstPersonView, getAvatarList(), candidates(), cycleSpectateTarget(), desired, getSpectateTargetId(), lookAt, lookMatrix (+18 more)

### Community 43 - "armor-bar.ts"

Cohesion: 0.48
Nodes (4): ArmorProgressElement, getBar(), hideArmorBar(), setArmorBar()

### Community 44 - "Third Person Camera"

Cohesion: 0.10
Nodes (24): adsSpring, approach(), boom, castDir, castFraction(), desired, forward, pivot (+16 more)

### Community 45 - "buildDialogPicker"

Cohesion: 0.28
Nodes (4): buildDialogPicker(), ChoicePickerElement, DialogPickerConfig, DialogPickerOption

### Community 46 - "Third Person Aim"

Cohesion: 0.13
Nodes (33): spawnEnemies(), spawnImpact(), DualPistol, lerp(), alertEnemiesNear(), alertEnemy(), isThrowingGrenade(), mpRegisterHit() (+25 more)

### Community 47 - "Loadout Preview"

Cohesion: 0.14
Nodes (12): gunsmithExtent(), LoadoutWeaponPreviewElement, webglAvailable(), buildHeadshotIcon(), buildWeaponIcon(), camera, getRenderer(), scene (+4 more)

### Community 48 - "Textures"

Cohesion: 0.16
Nodes (23): getQuality(), buildMaps(), canvasOf(), clamp01(), fbm(), makeBrickTexture(), makeCheckerTexture(), makeConcreteFloorMaps() (+15 more)

### Community 49 - "voice.test.ts"

Cohesion: 0.29
Nodes (3): audio, setup(), Socket

### Community 50 - "Loadout Panel"

Cohesion: 0.14
Nodes (15): WeaponChange, GameState, buildGrenadeIcon(), buildKitIcon(), KIT_ICON_PATHS, Inspect, LoadoutPanelElement, storeState (+7 more)

### Community 51 - "Maps"

Cohesion: 0.17
Nodes (15): dropPosition, pose, MapDefinition, mapProp, mapRail, mapRamp, mapRect, mapSlab (+7 more)

### Community 53 - "Lineup Slots"

Cohesion: 0.14
Nodes (19): assignSlots(), assignTeamSlots(), layoutSlots(), MAX_VISIBLE_SLOTS, SEAT_ORDER, slotEntrySide(), SlotMember, SlotPosition (+11 more)

### Community 54 - "Quality"

Cohesion: 0.13
Nodes (25): applyQuality(), applyStoredQuality(), applySun(), FPS_KEY, getQualityName(), isBoolean(), isFpsShown(), isQualityName() (+17 more)

### Community 56 - "Vitals"

Cohesion: 0.08
Nodes (37): DOWNED_MAX_HIT, LOW_HEALTH_FRACTION, MAX_ARMOR_HP, MAX_HP, PLATE_ARMOR, REGEN_DELAY_MS, REGEN_PER_SEC, clamp() (+29 more)

### Community 57 - "Corpses"

Cohesion: 0.08
Nodes (32): applyImpulse(), AXES, Body, collideGround(), collidePair(), collideWalls(), ContactPoint, Corpse (+24 more)

### Community 58 - "Glass"

Cohesion: 0.08
Nodes (28): addShard(), blastGlass(), buildFragments(), createGlassPane(), damageGlass(), GLASS_GRAVITY, GlassPane, glassTargets (+20 more)

### Community 59 - "Hit Reactions"

Cohesion: 0.11
Nodes (23): Applied, applyDip(), applyHitReaction(), applyRotation(), _axis, Channel, channel(), classify() (+15 more)

### Community 60 - "Menu Stage"

Cohesion: 0.15
Nodes (16): LineupMember, createSilhouette(), BODY_CLASS, createMiniPlate(), FADE_MS, isTeamLobby(), lobbyLayout(), MenuStageFactory (+8 more)

### Community 61 - "Menu Stage 2"

Cohesion: 0.12
Nodes (6): hasTeam(), lobbyTeam(), MenuStage, MenuStageElement, placePlate(), webglLikelyAvailable()

### Community 62 - "Pings"

Cohesion: 0.08
Nodes (30): castImpactRay(), getImpactTargets(), PingTarget, getAvatar(), sendMultiplayerPing(), acceptPing(), direction, getPings() (+22 more)

### Community 63 - "dependencies"

Cohesion: 0.40
Nodes (5): dependencies, dexie@^4.4.7, libopus-wasm@^0.5.1, three@0.160.0, dexie

### Community 65 - "Player Card"

Cohesion: 0.16
Nodes (12): buildEmblem(), closeDialog(), EMBLEM_IDS, EmblemId, EMBLEMS, EmblemShape, isEmblemId(), NAME_MAX (+4 more)

### Community 66 - "Package"

Cohesion: 0.12
Nodes (22): devDependencies, fake-indexeddb@^6.2.9, jsdom@^31.0.1, @types/bun@^1.4.5, @types/node@^26.6.12, @types/three@0.160, typescript@^7.0.2, vite@^8.4.1 (+14 more)

### Community 67 - "update.ts"

Cohesion: 0.10
Nodes (37): updateGlass(), updateArmor(), removeCorpse(), updateCorpses(), isDeathCamComplete(), getLocalExecutionActor(), isExecutionPresentationActive(), updateDeathSequence() (+29 more)

### Community 68 - "menu/types.ts"

Cohesion: 0.20
Nodes (6): MenuStageMode, msg, stage, MenuLayout, MenuScreen, MenuTab

### Community 69 - "Definitions"

Cohesion: 0.38
Nodes (8): DEFAULT_MAP, isMapKey(), MAP_KEYS, MAPS, getSelectedMapKey(), setSelectedMap(), MapKey, buildMapPicker()

### Community 70 - "Inventory"

Cohesion: 0.17
Nodes (18): canTargetDrop(), defaultDropPosition(), getPoseEyeY(), isWalkingOverDrop(), drop, pose, PoseState, Snapshot (+10 more)

### Community 71 - "Minimap"

Cohesion: 0.09
Nodes (13): Client, newPlayerId(), FakeSocket, welcome(), Emitter, Events, MatchmakingDeps, NetMode (+5 more)

### Community 72 - "Settings Panel"

Cohesion: 0.12
Nodes (20): Keybind, KEYBIND_GROUPS, KeybindGroup, buildSettingsPanel(), CATEGORY_INFO, closeDialog(), closeSettingsDialog(), EXECUTION_INFO (+12 more)

### Community 73 - "Lineup"

Cohesion: 0.09
Nodes (21): createLobbyLineup(), LineupStageFactory, lineupTeam(), LobbyLineup, LobbyLineupElement, placePlate(), createMemberPlate(), createOpenPlate() (+13 more)

### Community 74 - "Downtown"

Cohesion: 0.07
Nodes (35): BUILDING_A, BUILDING_B, BUILDING_C, BUILDING_D, BUILDING_E, BuildingParts, BUILDINGS, BuildingSpec (+27 more)

### Community 76 - "Lineup Environment"

Cohesion: 0.20
Nodes (11): buildEnvironment(), accent(), box(), buildEnvMap(), crate(), keep(), line(), mesh() (+3 more)

### Community 77 - "Tsconfig"

Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, esModuleInterop, isolatedModules, lib, module, moduleResolution, noEmit (+11 more)

### Community 78 - "maps/types.ts"

Cohesion: 0.09
Nodes (27): centroid(), getBombSites(), clamp(), site(), BUNKER, BUNKER_INTERIOR, COURTYARD, COURTYARD_INTERIOR (+19 more)

### Community 79 - "Fps Counter"

Cohesion: 0.07
Nodes (15): audio, calls, ENEMY_COUNT, HALF, MAP_SIZE, WALL_H, fixtures, setup (+7 more)

### Community 81 - "models/weapons/customization.ts"

Cohesion: 0.20
Nodes (9): createEnemy(), displayHeldFirearm, world, decorateWeapon(), Mounts, MOUNTS, named(), displayHeldFirearm() (+1 more)

### Community 82 - "Geometry"

Cohesion: 0.21
Nodes (10): geometryBox, geometryCylinder, ramp, rect, roomGeometry, slab, wall, subtractRect() (+2 more)

### Community 85 - "Compile Go"

Cohesion: 0.06
Nodes (34): clearReviveMarkers(), createMarker(), disposeMarker(), draw(), getReviveMarkerIds(), Marker, markers, markerScale() (+26 more)

### Community 86 - "View Mode"

Cohesion: 0.08
Nodes (38): scene, toggleWeaponHand(), getWeaponHandSide(), toggleWeaponHandSide(), getArmorUseProgress(), movementState, aimTmp, bodyAim (+30 more)

### Community 89 - "weapon-update.test.ts"

Cohesion: 0.14
Nodes (10): Dual, DualPistol, f, Flash, InstallOptions, makeDual(), make(), makeFlash() (+2 more)

### Community 90 - "scene.ts"

Cohesion: 0.07
Nodes (37): _inverse, _offset, SpatialSource, camera, FOG_COLOR, gunGroup, knifeViewmodel, models (+29 more)

### Community 92 - "Audio"

Cohesion: 0.29
Nodes (9): audioCtx, clamp(), getNoiseBuffer(), GunshotOptions, outputNode(), playGunshot(), noise(), setPannerPosition() (+1 more)

### Community 94 - "Settings Panel 2"

Cohesion: 0.34
Nodes (3): el(), SettingsPanelElement, show()

### Community 95 - "Update"

Cohesion: 0.09
Nodes (43): ARM, HostMsg, ActiveExecution, Actor, actor(), advance(), attackerAt(), blendYaw() (+35 more)

### Community 97 - "Corpses.Test"

Cohesion: 0.29
Nodes (7): getCorpseDebug(), f, FakeMaterial, makeRig(), material(), Rig, run()

### Community 99 - "Materials"

Cohesion: 0.26
Nodes (10): buildTextures(), createEnemyMaterials(), EnemyMaterials, EnemyTextures, getTextures(), makeCanvas(), makeTexture(), smooth() (+2 more)

### Community 101 - "touch-controls.ts"

Cohesion: 0.10
Nodes (27): LOADOUT_WINDOW_MS, clearGrenadeDrops(), drops, hasGrenadeSwapTarget(), interactGrenadeDrop(), nearby(), swapTarget(), syncGrenadeDrops() (+19 more)

### Community 103 - "loadout-panel.ts"

Cohesion: 0.09
Nodes (35): LEGACY_CAMO_IDS, buildLoadoutPanel(), buildLoadoutSummary(), choiceName(), closeDialog(), closeLoadoutDialog(), el(), LoadoutSlot (+27 more)

### Community 104 - "Multiplayer Loader"

Cohesion: 0.13
Nodes (12): coverMat, createArmorPickupMesh(), panelGeo, panelMat, plateGeo, ridgeGeo, ridgeMat, rimGeo (+4 more)

### Community 105 - "Vitals 2"

Cohesion: 0.38
Nodes (8): damageResult, vitals, applyDamage(), applyDownedDamage(), applyPlate(), finiteDamage(), regenerate(), TestVitals()

### Community 107 - "Downed Pose"

Cohesion: 0.40
Nodes (9): applyDownedPose(), applyRevivePose(), blendLeg(), blendQuat(), DOWNED_ROLL, eulerTmp, leanTorso(), lerpTo() (+1 more)

### Community 108 - "Package 2"

Cohesion: 0.20
Nodes (10): scripts, build, compile, compile:windows, dev, format, lint, start (+2 more)

### Community 110 - "Enemy Rig"

Cohesion: 0.23
Nodes (8): armIK(), DOWN, lookQuat(), _m, solveArm(), UP, _x, _y

### Community 114 - "Corpses 2"

Cohesion: 0.33
Nodes (9): killEnemy(), boot(), localX(), shinPts(), makeBody(), makeJoint(), ownerBody(), syncCorpse() (+1 more)

### Community 115 - "Traversal View"

Cohesion: 0.21
Nodes (10): WeaponState, PlayerUpdateResult, LocalAvatar, KNIFE_SWING_TIME, TraversalKind, bump(), smooth(), KINDS (+2 more)

### Community 116 - ".Oxlintrc"

Cohesion: 0.25
Nodes (7): categories, correctness, ignorePatterns, plugins, rules, typescript/no-explicit-any, $schema

### Community 118 - "voice.ts"

Cohesion: 0.15
Nodes (8): Capture, hasVoiceActivity(), MAX_VOICE_PACKET, Speaker, VoiceAudio, VoiceCapture, VoiceMode, libopus-wasm

### Community 119 - "Corpses 3"

Cohesion: 0.25
Nodes (12): lobbyState, playerInfo, roomConfig, roundState, BombSite, point, canStartLobby(), configOf() (+4 more)

### Community 122 - "Settings Panel.Test"

Cohesion: 0.33
Nodes (3): PanelModule, QualityModule, StoreModule

### Community 126 - "Hold Action Prompt"

Cohesion: 0.27
Nodes (4): getHoldActionPrompt(), HoldActionPromptElement, HoldPromptState, HoldPromptTone

### Community 127 - "Package 3"

Cohesion: 0.36
Nodes (9): DEFAULT_EXECUTION_TYPE, EXECUTION_SETTING_KEY, EXECUTION_TYPES, ExecutionType, getExecutionType(), isExecutionType(), setExecutionType(), getSetting() (+1 more)

### Community 128 - "Readme 2"

Cohesion: 0.50
Nodes (4): Runtime-generated textures, Procedural character and weapon models, Static game assets, Synthesized audio

### Community 129 - "Foundry"

Cohesion: 0.33
Nodes (6): enemies, startSoloExecutionPresentation(), ExecutionPose, executionPositionValid(), mocks, trySoloExecution()

## Ambiguous Edges - Review These

- `Development Go multiplayer server` → `Placeholder frontend assets file` [AMBIGUOUS]
  server/assets/placeholder.txt · relation: conceptually_related_to

## Knowledge Gaps

- **48 isolated node(s):** `shooty/server`, `Hello Kitty portrait`, `Hello Kitty (bangs) portrait`, `Host server listener`, `LAN multiplayer URLs` (+43 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1125 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **30 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `Multiplayer Loader` to `downed.ts`, `third-person-aim.ts`, `Weapon Materials`, `Animations`, `input.ts`, `Map`, `Enemy Ai`, `mp-game.ts`, `Weapon Drops`, `Movement Physics`, `Lineup Avatar`, `Impacts`, `Third Person Avatar Pose`, `Revive Hands`, `Armor Viewmodel`, `Remote Players`, `loop.ts`, `Traversal Pose`, `Hud`, `Traversal`, `systems/grenades.ts`, `Map 2`, `Spectate`, `Third Person Camera`, `Third Person Aim`, `Loadout Preview`, `Textures`, `Lineup Slots`, `Quality`, `Vitals`, `Corpses`, `Glass`, `Hit Reactions`, `Pings`, `dependencies`, `Package`, `Lineup Environment`, `Fps Counter`, `models/weapons/customization.ts`, `Compile Go`, `View Mode`, `weapon-update.test.ts`, `scene.ts`, `Update`, `Corpses.Test`, `Materials`, `touch-controls.ts`, `Downed Pose`, `Enemy Rig`, `Traversal View`, `Foundry`?**
  _High betweenness centrality (0.115) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `bind()` (e.g. with `.on()` and `.sendGrenadePickup()`) actually correct?**
  _`bind()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **What connects `shooty/server`, `Hello Kitty portrait`, `Hello Kitty (bangs) portrait` to the rest of the system?**
  _48 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `downed.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.050101010101010104 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `Fps Counter` to `downed.ts`, `protocol.ts`, `third-person-aim.ts`, `Weapon Materials`, `Animations`, `input.ts`, `Loadout 2`, `Enemy Ai`, `multiplayer.test.ts`, `Customization`, `mp-game.ts`, `Weapon Drops`, `Movement Physics`, `Lineup Avatar`, `Session`, `Impacts`, `Validate`, `Lobby View`, `Remote Players`, `Round Hud`, `loop.ts`, `Store`, `Traversal Pose`, `multiplayer-loader.ts`, `Traversal`, `systems/grenades.ts`, `Map 2`, `Spectate`, `armor-bar.ts`, `Third Person Camera`, `buildDialogPicker`, `Third Person Aim`, `Textures`, `voice.test.ts`, `Loadout Panel`, `Lineup Slots`, `Quality`, `Vitals`, `Glass`, `Hit Reactions`, `Menu Stage`, `Pings`, `player-card.test.ts`, `Package`, `update.ts`, `menu/types.ts`, `Definitions`, `Inventory`, `Minimap`, `Lineup`, `Downtown`, `maps/types.ts`, `models/weapons/customization.ts`, `Compile Go`, `View Mode`, `weapon-update.test.ts`, `scene.ts`, `Update`, `Corpses.Test`, `touch-controls.ts`, `loadout-panel.ts`, `Multiplayer Loader`, `Enemy Rig`, `Traversal View`, `voice.ts`, `Toast`, `Settings Panel.Test`, `Hold Action Prompt`, `Package 3`, `Foundry`, `ConnectionQualityElement`?**
  _High betweenness centrality (0.091) - this node is a cross-community bridge._
- **Should `protocol.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07575757575757576 - nodes in this community are weakly interconnected._

### Low-confidence Hints

_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Development Go multiplayer server` and `Placeholder frontend assets file`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
