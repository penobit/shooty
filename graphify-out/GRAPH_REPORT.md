# Graph Report - shooty (2026-12-20)

## Corpus Check

- 0 files · ~0 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary

- 3658 nodes · 10348 edges · 156 communities (122 shown, 34 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 381 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)

- Downed
- Protocol
- Host
- Weapon Materials
- Animations
- Shooting
- Map
- Loadout
- Multiplayer
- Loadout 2
- Enemy Ai
- Client
- Customization
- Mp Game
- Weapon Drops
- Weapons
- Movement Physics
- Lineup Avatar
- Matchmaking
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
- Bomb
- Store
- Lineup Stage
- Traversal Pose
- Death Cam
- Armor Pickups
- Hud
- Session
- Traversal
- Multiplayer 2
- Grenades
- Map 2
- Spectate
- Armor
- Third Person Camera
- Transport
- Third Person Aim
- Loadout Preview
- Textures
- Grenades 2
- Loadout Panel
- Maps
- Voice
- Lineup Slots
- Quality
- Grenade Effects
- Vitals
- Corpses
- Glass
- Hit Reactions
- Menu Stage
- Menu Stage 2
- Pings
- Multiplayer.Test
- Lineup Plate
- Player Card
- Package
- Loop
- Shell
- Definitions
- Inventory
- Minimap
- Settings Panel
- Lineup
- Downtown
- Third Person Avatar
- Lineup Environment
- Tsconfig
- Jungle
- Fps Counter
- Drop Geometry
- Enemies
- Geometry
- Store.Test
- Shell.Test
- Compile Go
- View Mode
- Vitals Overlay
- Revive Markers
- Weapon Update.Test
- Scope
- Vite.Config
- Audio
- Types
- Settings Panel 2
- Update
- Downtown 2
- Corpses.Test
- Touch Controls
- Materials
- Grenade Drops
- Loadout Window
- Mp Game.Test
- Dev Go
- Multiplayer Loader
- Vitals 2
- Character Panel
- Downed Pose
- Package 2
- Host Bomb.Test
- Enemy Rig
- Armor Meter
- Room Browser
- Bomb Sites
- Corpses 2
- Traversal View
- .Oxlintrc
- Lighting
- Glass.Test
- Corpses 3
- Toast
- Constants
- Settings Panel.Test
- Hold Action
- Session Lifecycle.Test
- Session Rooms.Test
- Hold Action Prompt
- Package 3
- Readme 2
- Foundry
- Dialog Picker
- Icons
- Enemy
- Host Modes.Test
- Host.Test
- Validate 2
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

## God Nodes (most connected - your core abstractions)

1. `vitest` - 148 edges
2. `three` - 127 edges
3. `Host` - 102 edges
4. `TeamId` - 54 edges
5. `gameRoom` - 50 edges
6. `game` - 45 edges
7. `Session` - 39 edges
8. `player` - 38 edges
9. `camera` - 37 edges
10. `bind()` - 35 edges

## Surprising Connections (you probably didn't know these)

- `Placeholder frontend assets file` --conceptually_related_to--> `Development Go multiplayer server` [AMBIGUOUS]
  server/assets/placeholder.txt → README.md
- `startProxiedLan()` --calls--> `startGoServer()` [EXTRACTED]
  vite.config.ts → server/dev-go.ts
- `host()` --calls--> `Host` [EXTRACTED]
  js/net/camera-mode.test.ts → js/net/host.ts
- `room()` --calls--> `Host` [EXTRACTED]
  js/net/host-bots.test.ts → js/net/host.ts
- `makeHost()` --calls--> `Host` [EXTRACTED]
  js/net/host-extra.test.ts → js/net/host.ts

## Import Cycles

- 2-file cycle: `js/systems/traversal-path.ts -> js/systems/traversal.ts -> js/systems/traversal-path.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/ads.ts`
- 3-file cycle: `js/entities/glass.ts -> js/world/collision.ts -> js/world/map.ts -> js/entities/glass.ts`
- 3-file cycle: `js/systems/downed.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/downed.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 3-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/ads.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/input.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/weapon-drops.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/weapon-inspect.ts -> js/systems/ads.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/systems/shooting.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 3-file cycle: `js/systems/armor.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/armor.ts`
- 3-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`

## Hyperedges (group relationships)

- **Multiplayer session flow** — multiplayer_lobby_flow, multiplayer_room_owner, multiplayer_bots, multiplayer_quick_match [INFERRED 0.75]

## Communities (156 total, 34 thin omitted)

### Community 0 - "Downed"

Cohesion: 0.05
Nodes (69): player, PlayerState, WindowDef, setAvatarDowned(), expireStaleBombAction(), syncBombHoldAction(), bindDowned(), bleedLeft() (+61 more)

### Community 1 - "Protocol"

Cohesion: 0.05
Nodes (65): LogConn, pose, SITES, pose, room(), makeHost(), MockConn, pose (+57 more)

### Community 2 - "Host"

Cohesion: 0.07
Nodes (5): join(), Host, join(), setup(), otherTeam()

### Community 3 - "Weapon Materials"

Cohesion: 0.08
Nodes (59): addHands(), AddHandsOptions, handDetails, at(), ball(), cyl(), rbox(), segment() (+51 more)

### Community 4 - "Animations"

Cohesion: 0.05
Nodes (65): bodyOffset, ensureModel(), hideSlideLegs(), legs, pitchAxis, updateSlideLegs(), getDualPistols(), finishWeaponHandSwitch() (+57 more)

### Community 5 - "Shooting"

Cohesion: 0.09
Nodes (55): damageGlass(), DualPistol, applyStoredLoadout(), createMagAmmo(), createWeaponState(), game, getEquippedWeapon(), initialLoadout (+47 more)

### Community 6 - "Map"

Cohesion: 0.04
Nodes (56): addMesh(), addProp(), addRotatedBoxCollider(), applyAtmosphere(), applyMap(), asphaltMat, barrierMat, buildDecor() (+48 more)

### Community 8 - "Multiplayer"

Cohesion: 0.07
Nodes (53): CAMERA_MODES, getLoadout(), getVoiceChat(), startRoomVoice(), stopRoomVoice(), openSettingsDialog(), buildMatchCard(), teamColor() (+45 more)

### Community 9 - "Loadout 2"

Cohesion: 0.09
Nodes (41): closeDialog(), closeLoadoutDialog(), buildKitIcon(), KIT_ICON_PATHS, Inspect, LoadoutSlot, bindArrowNavigation(), bindMatchNavigation() (+33 more)

### Community 10 - "Enemy Ai"

Cohesion: 0.06
Nodes (47): ENEMY_STEP_PANNER_RANGE, ENEMY_STEP_RANGE, enemyStepVolume(), ARM, selectWorldPistolMuzzle(), alertEnemiesNear(), alertEnemy(), animateWalk() (+39 more)

### Community 11 - "Client"

Cohesion: 0.07
Nodes (22): Client, newPlayerId(), LobbyState, NetMode, RoomConfig, WeaponPose, createRoom(), config (+14 more)

### Community 12 - "Customization"

Cohesion: 0.09
Nodes (33): AudioPosition, SoundBank, SoundCue, sounds, calls, LEGACY_CAMO_IDS, ar, CAMO_KEYS (+25 more)

### Community 13 - "Mp Game"

Cohesion: 0.09
Nodes (45): getWeaponHandScale(), avatarDamaged(), getAvatarPosition(), setAvatarDead(), teleportAvatar(), onStoreChange(), cancelGrenadeThrow(), getGrenadeView() (+37 more)

### Community 14 - "Weapon Drops"

Cohesion: 0.07
Nodes (47): addSoloDrop(), aimAtDrop(), applyArrivalAnim(), arm, axis, canSeeDrop(), clearDroppedWeapons(), contactEnd() (+39 more)

### Community 15 - "Weapons"

Cohesion: 0.16
Nodes (11): gameMember, gameRoom, gameRound, grenadeDrop, holdAction, weaponDrop, weaponInventory, distance() (+3 more)

### Community 16 - "Movement Physics"

Cohesion: 0.07
Nodes (43): getWeaponHandSide(), toggleWeaponHandSide(), DOWNED_SPEED_MUL, accelerateToward(), AIR_ACCEL, airAccelerate(), applyFriction(), applyLanding() (+35 more)

### Community 17 - "Lineup Avatar"

Cohesion: 0.05
Nodes (44): LEG, ASSAULT_DIR, ASSAULT_GRIP, ASSAULT_TOP, AvatarPose, AvatarState, _basis, _bx (+36 more)

### Community 18 - "Matchmaking"

Cohesion: 0.06
Nodes (21): defaultDeps, findMatch(), fail(), poll(), settle(), status(), MatchmakingDeps, MatchmakingStatus (+13 more)

### Community 19 - "Readme"

Cohesion: 0.04
Nodes (47): game-fps-counter element (hidden by default), game-hud element, game-menu element (id msg), Shooty game page (index.html), game-scope element, js/main.ts module entry point, assets/styles.css stylesheet, touch-controls element (+39 more)

### Community 20 - "Impacts"

Cohesion: 0.08
Nodes (41): acquireParticle(), addDecal(), clearImpacts(), Decal, DECAL_CAP, DECAL_FADE, DECAL_LIFE, decalQuat (+33 more)

### Community 21 - "Third Person Avatar Pose"

Cohesion: 0.05
Nodes (45): AIR_FALL_EXT_L, AIR_FALL_EXT_R, AIR_FALL_L, AIR_FALL_R, AIR_RISE_L, AIR_RISE_R, dqTmp, elbowQ (+37 more)

### Community 22 - "Revive Hands"

Cohesion: 0.06
Nodes (42): addBatmanGauntlet(), buildHand(), buildWeaponPalm(), areReviveHandsVisible(), bomb, buildArm(), buildHand(), dark (+34 more)

### Community 23 - "Validate"

Cohesion: 0.14
Nodes (38): base, host(), isCameraMode(), isGameMode(), cleanName(), isFirearmKey(), isHoldActionKind(), isRecord() (+30 more)

### Community 24 - "Armor Viewmodel"

Cohesion: 0.05
Nodes (41): bone(), buildHand(), _dir, _f, FINGER_LEN, _g, _gf, _gp (+33 more)

### Community 25 - "Game Rooms"

Cohesion: 0.09
Nodes (18): fakeGameSocket, GameRooms, gameSocket, RoomListing, GameError(), sendGame(), newGameSocketHandler(), roomError() (+10 more)

### Community 26 - "Lobby View"

Cohesion: 0.10
Nodes (28): GAME_MODE_NAMES, LOBBY_COUNTDOWN_MS, RoomListing, CAMERA_LABELS, el(), errText(), formatClock(), formatElapsed() (+20 more)

### Community 27 - "Remote Players"

Cohesion: 0.10
Nodes (39): scene, TEAM_COLORS, advanceTraversal(), applyAvatarStyle(), avatars, avatarShot(), breakWindowIfReached(), clearAvatars() (+31 more)

### Community 28 - "Round Hud"

Cohesion: 0.10
Nodes (26): PlayerInfo, RoundState, aliveCounts(), bombView(), team(), buildRoundHudView(), emptyView(), ffaView() (+18 more)

### Community 29 - "Game Rooms Test"

Cohesion: 0.09
Nodes (34): NewGameRooms(), sendGame(), TestGameRoomCreateJoinAndOwnerTransfer(), TestGameRoomLobbyControls(), TestGameRoomRejectsDuplicateIdentity(), TestLoadoutValidation(), validCustomization(), validLoadout() (+26 more)

### Community 30 - "Bomb"

Cohesion: 0.10
Nodes (31): playTone(), _inverse, _offset, SpatialSource, toListenerSpace(), beepInterval(), bindBombHold(), bombDisposables (+23 more)

### Community 31 - "Store"

Cohesion: 0.09
Nodes (38): CameraMode, isSkinKey(), migrateLegacyCamos(), DEFAULT_EMBLEM, defaultProfile(), emit(), isNetMode(), isRecord() (+30 more)

### Community 32 - "Lineup Stage"

Cohesion: 0.11
Nodes (3): EnemyUserData, LineupAvatar, LineupStage

### Community 33 - "Traversal Pose"

Cohesion: 0.07
Nodes (34): applyTraversalPose(), blendLeg(), blendQuat(), clearRoll(), CLIMB_KEYS, eulerTmp, gripLedge(), gripWeight() (+26 more)

### Community 34 - "Death Cam"

Cohesion: 0.09
Nodes (27): fixtures, camera, FOG_COLOR, setup, gunGroup, awayDir, isDeathCamActive(), isDeathCamComplete() (+19 more)

### Community 35 - "Armor Pickups"

Cohesion: 0.07
Nodes (28): coverMat, createArmorPickupMesh(), panelGeo, panelMat, plateGeo, ridgeGeo, ridgeMat, rimGeo (+20 more)

### Community 36 - "Hud"

Cohesion: 0.09
Nodes (37): getMpGameMode(), getMultiplayerOpponents(), ammoEl, armorBreakEl, crosshairEl, dmgDirRoot, DmgMarker, dmgMarkers (+29 more)

### Community 37 - "Session"

Cohesion: 0.09
Nodes (7): ClientMsg, TeamId, Avatar, RosterEntry, ClientSession, BombBinding, RoundHudView

### Community 38 - "Traversal"

Cohesion: 0.09
Nodes (28): BODY_SAMPLES, bodyTopAt(), clamp01(), CLIMB_MAX_HEIGHT, detectTraversal(), farEnd(), free(), FeetPosition (+20 more)

### Community 39 - "Multiplayer 2"

Cohesion: 0.12
Nodes (33): getProfile(), updatePrefs(), createRoomBrowser(), backToMainMenu(), buildCameraPicker(), buildGameModePicker(), cancelQuickMatch(), clampInt() (+25 more)

### Community 40 - "Grenades"

Cohesion: 0.09
Nodes (30): raycaster, glassTargets, _a, addGrenade(), applyHeDamage(), arm, _b, detonate() (+22 more)

### Community 41 - "Map 2"

Cohesion: 0.13
Nodes (25): findSpawnSpot(), blocksWorldMove(), collidesWithWall(), wallPenetration(), collidesWithPlatform(), collidesWithProp(), collidesWithStairs(), getGroundHeight() (+17 more)

### Community 42 - "Spectate"

Cohesion: 0.12
Nodes (29): FirstPersonView, getAvatar(), getAvatarPose(), candidates(), cycleSpectateTarget(), desired, getSpectateTargetId(), lookAt (+21 more)

### Community 43 - "Armor"

Cohesion: 0.12
Nodes (28): ARMOR_USE_TIME, ArmorPickup, canUseArmorPlate(), collectPickup(), cue, finishArmorUse(), getArmorLower(), getArmorUseProgress() (+20 more)

### Community 44 - "Third Person Camera"

Cohesion: 0.10
Nodes (27): adsSpring, approach(), boom, castDir, castFraction(), desired, forward, getThirdPersonCameraCloseness() (+19 more)

### Community 45 - "Transport"

Cohesion: 0.12
Nodes (17): FakeSocket, welcome(), createPeer(), describePeerError(), errKind(), loadPeerModule(), NET_TIMEOUT_MS, NetError (+9 more)

### Community 46 - "Third Person Aim"

Cohesion: 0.11
Nodes (25): getRecoilKick(), getSpreadScale(), getViewAngles(), kickScale(), patternFor(), recordShot(), resetRecoil(), updateRecoil() (+17 more)

### Community 47 - "Loadout Preview"

Cohesion: 0.11
Nodes (14): buildFirearmModel(), isExistingModel(), buildKnife(), gunsmithExtent(), LoadoutWeaponPreviewElement, webglAvailable(), buildWeaponIcon(), camera (+6 more)

### Community 48 - "Textures"

Cohesion: 0.16
Nodes (23): getQuality(), buildMaps(), canvasOf(), clamp01(), fbm(), makeBrickTexture(), makeCheckerTexture(), makeConcreteFloorMaps() (+15 more)

### Community 49 - "Grenades 2"

Cohesion: 0.10
Nodes (23): GRENADE_STEP, GrenadeBody, GrenadeWorld, simulateGrenade(), stepGrenade(), world, createGrenadeCounts(), FLASH_MAX_BLIND (+15 more)

### Community 50 - "Loadout Panel"

Cohesion: 0.14
Nodes (13): buildLoadoutSummary(), choiceName(), currentLoadout(), el(), buildGrenadeIcon(), LoadoutPanelElement, LoadoutSummaryElement, weapon() (+5 more)

### Community 51 - "Maps"

Cohesion: 0.13
Nodes (20): lobbyState, playerInfo, roomConfig, roundState, BombSite, MapDefinition, mapProp, mapRail (+12 more)

### Community 52 - "Voice"

Cohesion: 0.14
Nodes (7): Call, Connection, FakePeer, setup(), VoiceChat, close(), VoiceMode

### Community 53 - "Lineup Slots"

Cohesion: 0.15
Nodes (23): assignSlots(), assignTeamSlots(), layoutSlots(), MAX_VISIBLE_SLOTS, SEAT_ORDER, slotEntrySide(), SlotLayout, SlotMember (+15 more)

### Community 54 - "Quality"

Cohesion: 0.13
Nodes (26): applyQuality(), applyStoredQuality(), applySun(), FPS_KEY, getQualityName(), isBoolean(), isFpsShown(), isQualityName() (+18 more)

### Community 55 - "Grenade Effects"

Cohesion: 0.11
Nodes (26): Blast, blasts, blindLocalPlayer(), canBodyGeo, clearGrenadeEffects(), cloudDensity(), clouds, fireballGeo (+18 more)

### Community 56 - "Vitals"

Cohesion: 0.17
Nodes (22): DOWNED_MAX_HIT, MAX_ARMOR_HP, MAX_HP, PLATE_ARMOR, REGEN_DELAY_MS, REGEN_PER_SEC, clamp(), damageLocalPlayer() (+14 more)

### Community 57 - "Corpses"

Cohesion: 0.08
Nodes (25): AXES, Body, ContactPoint, Corpse, CorpseDebugBody, corpses, Joint, ju (+17 more)

### Community 58 - "Glass"

Cohesion: 0.11
Nodes (23): addShard(), blastGlass(), buildFragments(), clearGlass(), createGlassPane(), GLASS_GRAVITY, GlassPane, makeShardMaterial() (+15 more)

### Community 59 - "Hit Reactions"

Cohesion: 0.12
Nodes (22): Applied, applyDip(), applyHitReaction(), applyRotation(), _axis, Channel, channel(), classify() (+14 more)

### Community 60 - "Menu Stage"

Cohesion: 0.11
Nodes (17): BODY_CLASS, FADE_MS, hasTeam(), isTeamLobby(), lobbyLayout(), lobbyTeam(), MenuStageElement, MenuStageFactory (+9 more)

### Community 61 - "Menu Stage 2"

Cohesion: 0.15
Nodes (3): createMiniPlate(), MenuStage, updateMiniPlate()

### Community 62 - "Pings"

Cohesion: 0.16
Nodes (18): castImpactRay(), getImpactTargets(), PingTarget, sendMultiplayerPing(), acceptPing(), clearPings(), direction, makeBar() (+10 more)

### Community 63 - "Multiplayer.Test"

Cohesion: 0.10
Nodes (12): Emitter, Events, act(), enterLobby(), hooks, hud, lineupState, press() (+4 more)

### Community 64 - "Lineup Plate"

Cohesion: 0.14
Nodes (19): createLobbyLineup(), LineupMember, LineupStageFactory, lineupTeam(), placePlate(), createMemberPlate(), createOpenPlate(), createSilhouette() (+11 more)

### Community 65 - "Player Card"

Cohesion: 0.12
Nodes (13): buildEmblem(), closeDialog(), EMBLEM_IDS, EmblemId, EMBLEMS, EmblemShape, isEmblemId(), NAME_MAX (+5 more)

### Community 66 - "Package"

Cohesion: 0.12
Nodes (22): devDependencies, fake-indexeddb@^6.2.9, jsdom@^31.0.1, @types/bun@^1.4.5, @types/node@^26.6.12, @types/three@0.160, typescript@^7.0.2, vite@^8.4.1 (+14 more)

### Community 67 - "Loop"

Cohesion: 0.12
Nodes (13): renderer, boot(), booted, calls, updateHandStyle(), initStore(), createUpdateHandler(), animate() (+5 more)

### Community 68 - "Shell"

Cohesion: 0.16
Nodes (14): el(), eventKeyName(), getActiveShell(), isTypingTarget(), MENU_TABS, menuScale(), MenuShell, MenuShellElement (+6 more)

### Community 69 - "Definitions"

Cohesion: 0.25
Nodes (12): DEFAULT_MAP, isMapKey(), MAP_KEYS, MAPS, getSelectedMapKey(), setSelectedMap(), MapKey, getPrefs() (+4 more)

### Community 70 - "Inventory"

Cohesion: 0.20
Nodes (14): canTargetDrop(), defaultDropPosition(), getPoseEyeY(), isWalkingOverDrop(), drop, pose, WeaponAction, DroppedWeapon (+6 more)

### Community 71 - "Minimap"

Cohesion: 0.14
Nodes (15): getAvatarList(), getMpRound(), isFriendlyTeam(), getPings(), dot(), dpr, GameMinimapElement, getMinimap() (+7 more)

### Community 72 - "Settings Panel"

Cohesion: 0.12
Nodes (19): QUALITY_NAMES, QualityPreset, Keybind, KEYBIND_GROUPS, KeybindGroup, CATEGORY_INFO, closeDialog(), closeSettingsDialog() (+11 more)

### Community 74 - "Downtown"

Cohesion: 0.10
Nodes (19): BUILDING_A, BUILDING_B, BUILDING_C, BUILDING_D, BUILDING_E, BUILDINGS, DoorSpec, DOWNTOWN_PITS (+11 more)

### Community 75 - "Third Person Avatar"

Cohesion: 0.16
Nodes (19): aimTmp, bodyAim, expK(), getThirdPersonAvatarState(), ledgeScratch, ensureAvatar(), getAvatar(), hideThirdPersonAvatar() (+11 more)

### Community 76 - "Lineup Environment"

Cohesion: 0.15
Nodes (12): buildEnvironment(), accent(), box(), buildEnvMap(), crate(), keep(), line(), mesh() (+4 more)

### Community 77 - "Tsconfig"

Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, esModuleInterop, isolatedModules, lib, module, moduleResolution, noEmit (+11 more)

### Community 78 - "Jungle"

Cohesion: 0.17
Nodes (11): BUNKER, BUNKER_INTERIOR, COURTYARD, COURTYARD_INTERIOR, border(), lowWall(), JUNGLE, JUNGLE_PROPS (+3 more)

### Community 79 - "Fps Counter"

Cohesion: 0.12
Nodes (5): GameFpsCounterElement, GameHudElement, loaded, GameMenuElement, GameScopeElement

### Community 80 - "Drop Geometry"

Cohesion: 0.26
Nodes (13): dropPosition, pose, eyeY(), poseNumber(), canTargetDrop(), defaultDropPosition(), poseEyeY(), TestDropGeometry() (+5 more)

### Community 81 - "Enemies"

Cohesion: 0.16
Nodes (14): createEnemy(), enemies, ENEMY_ARMOR, SPAWN_DISTANCES, spawnEnemies(), SpawnSpot, displayHeldFirearm, world (+6 more)

### Community 82 - "Geometry"

Cohesion: 0.23
Nodes (10): geometryBox, geometryCylinder, ramp, rect, roomGeometry, slab, wall, subtractRect() (+2 more)

### Community 83 - "Store.Test"

Cohesion: 0.13
Nodes (8): DB_NAME, defaultPrefs(), flushStore(), resetStoreForTests(), StoreSection, fakeLocalStorage(), reload(), DEFAULT_LOADOUT

### Community 84 - "Shell.Test"

Cohesion: 0.15
Nodes (10): MenuStageMode, msg, stage, MenuAction, MenuLayout, MenuScreen, MenuTab, f (+2 more)

### Community 85 - "Compile Go"

Cohesion: 0.17
Nodes (6): SKIN_KEYS, args, root, windows, body(), waitForBody()

### Community 86 - "View Mode"

Cohesion: 0.24
Nodes (13): f, canToggleViewMode(), getMatchCameraMode(), getViewMode(), isThirdPerson(), Listener, listeners, onViewModeChange() (+5 more)

### Community 87 - "Vitals Overlay"

Cohesion: 0.17
Nodes (12): LOW_HEALTH_FRACTION, action(), actionLabels(), labels(), fixtures, shell(), apply(), getCanvas() (+4 more)

### Community 88 - "Revive Markers"

Cohesion: 0.23
Nodes (12): clearReviveMarkers(), createMarker(), disposeMarker(), draw(), getReviveMarkerIds(), Marker, markers, markerScale() (+4 more)

### Community 89 - "Weapon Update.Test"

Cohesion: 0.14
Nodes (10): Dual, DualPistol, f, Flash, InstallOptions, makeDual(), make(), makeFlash() (+2 more)

### Community 90 - "Scope"

Cohesion: 0.21
Nodes (13): breathHintEl, forceScopeOff(), getScopeSway(), isScopedWeapon(), MaterialState, originalMaterialState, overlayEl, ScopeSway (+5 more)

### Community 91 - "Vite.Config"

Cohesion: 0.17
Nodes (7): isTestFile(), characterPortraits(), lanPlugin(), lanPort, multiplayerProxy, safeGameHmr(), startProxiedLan()

### Community 92 - "Audio"

Cohesion: 0.20
Nodes (11): audioCtx, clamp(), getNoiseBuffer(), GunshotOptions, outputNode(), playGunshot(), noise(), playNoise() (+3 more)

### Community 93 - "Types"

Cohesion: 0.18
Nodes (13): BuildingParts, BuildingSpec, BombSiteDef, GroundRect, MapStyle, MapTheme, PitDef, PropKind (+5 more)

### Community 94 - "Settings Panel 2"

Cohesion: 0.34
Nodes (3): el(), SettingsPanelElement, show()

### Community 95 - "Update"

Cohesion: 0.37
Nodes (10): updateGlass(), updateDeathSequence(), updateGrenades(), isRoundFrozen(), updatePlayer(), update(), updateFrozenPlayer(), updateMp() (+2 more)

### Community 96 - "Downtown 2"

Cohesion: 0.18
Nodes (10): DOWNTOWN, makeBuilding(), pushWall(), wallAlong(), segmentsBetween(), BUILDING_FOOTPRINTS, Rect, windowRanges() (+2 more)

### Community 97 - "Corpses.Test"

Cohesion: 0.19
Nodes (12): clearCorpses(), getCorpseDebug(), removeCorpse(), syncCorpse(), f, FakeMaterial, makeRig(), material() (+4 more)

### Community 98 - "Touch Controls"

Cohesion: 0.22
Nodes (6): prepareGrenade(), f, throwGrenade(), isLocalDead(), TouchControls, update()

### Community 99 - "Materials"

Cohesion: 0.26
Nodes (10): buildTextures(), createEnemyMaterials(), EnemyMaterials, EnemyTextures, getTextures(), makeCanvas(), makeTexture(), smooth() (+2 more)

### Community 100 - "Grenade Drops"

Cohesion: 0.33
Nodes (10): clearGrenadeDrops(), drops, hasGrenadeSwapTarget(), interactGrenadeDrop(), nearby(), setGrenadePickupSender(), swapTarget(), syncGrenadeDrops() (+2 more)

### Community 101 - "Loadout Window"

Cohesion: 0.45
Nodes (8): isLoadoutWindowOpen(), openRespawnLoadout(), startLoadoutWindow(), stopLoadoutWindow(), tickLoadoutWindow(), exitGameControl(), isTouchDevice(), requestGameControl()

### Community 102 - "Mp Game.Test"

Cohesion: 0.18
Nodes (7): begin(), f, foe, Handler, makeSession(), me, dmgFlashEl

### Community 103 - "Dev Go"

Cohesion: 0.30
Nodes (9): buildGo(), isGoSource(), launch(), message(), startGoServer(), nextBinary(), reload(), requestReload() (+1 more)

### Community 104 - "Multiplayer Loader"

Cohesion: 0.25
Nodes (10): registerMenuHooks(), registerTabHandler(), ACTION_IDS, ensureLoaded(), multiplayerMenuActions(), MultiplayerModule, openMultiplayer(), prefetchMultiplayer() (+2 more)

### Community 105 - "Vitals 2"

Cohesion: 0.38
Nodes (8): damageResult, vitals, applyDamage(), applyDownedDamage(), applyPlate(), finiteDamage(), regenerate(), TestVitals()

### Community 106 - "Character Panel"

Cohesion: 0.31
Nodes (3): SKINS, buildCharacterPanel(), CharacterPanelElement

### Community 107 - "Downed Pose"

Cohesion: 0.40
Nodes (9): applyDownedPose(), applyRevivePose(), blendLeg(), blendQuat(), DOWNED_ROLL, eulerTmp, leanTorso(), lerpTo() (+1 more)

### Community 108 - "Package 2"

Cohesion: 0.20
Nodes (10): scripts, build, compile, compile:windows, dev, format, lint, start (+2 more)

### Community 109 - "Host Bomb.Test"

Cohesion: 0.25
Nodes (4): conn(), setup(), advance(), goLive()

### Community 110 - "Enemy Rig"

Cohesion: 0.28
Nodes (7): DOWN, lookQuat(), _m, solveArm(), UP, _x, _y

### Community 111 - "Armor Meter"

Cohesion: 0.31
Nodes (5): ArmorMeterElement, flashArmorMeterBreak(), getMeter(), SEGMENTS, setArmorMeter()

### Community 113 - "Bomb Sites"

Cohesion: 0.43
Nodes (6): centroid(), getBombSites(), clamp(), site(), MapDefinition, BOMB_SITE_RADIUS

### Community 114 - "Corpses 2"

Cohesion: 0.39
Nodes (8): killEnemy(), boot(), localX(), shinPts(), makeBody(), makeJoint(), ownerBody(), V()

### Community 115 - "Traversal View"

Cohesion: 0.39
Nodes (6): TraversalKind, bump(), smooth(), KINDS, traversalCameraOffset(), TraversalViewOffset

### Community 116 - ".Oxlintrc"

Cohesion: 0.25
Nodes (7): categories, correctness, ignorePatterns, plugins, rules, typescript/no-explicit-any, $schema

### Community 117 - "Lighting"

Cohesion: 0.29
Nodes (6): LampFixture, LAMPS, pointLights, setLampRing(), sun, SUN_DIR

### Community 119 - "Corpses 3"

Cohesion: 0.38
Nodes (7): applyImpulse(), collideGround(), collidePair(), collideWalls(), limitJoint(), solveJoint(), step()

### Community 121 - "Constants"

Cohesion: 0.60
Nodes (4): ENEMY_COUNT, HALF, MAP_SIZE, WALL_H

### Community 122 - "Settings Panel.Test"

Cohesion: 0.33
Nodes (3): PanelModule, QualityModule, StoreModule

### Community 123 - "Hold Action"

Cohesion: 0.40
Nodes (3): HoldAction, HoldActionKind, HoldActionSender

### Community 127 - "Package 3"

Cohesion: 0.40
Nodes (5): dependencies, dexie@^4.4.7, peerjs@^1.5.5, three@0.160.0, dexie

### Community 128 - "Readme 2"

Cohesion: 0.50
Nodes (4): Runtime-generated textures, Procedural character and weapon models, Static game assets, Synthesized audio

### Community 135 - "Validate 2"

Cohesion: 0.67
Nodes (3): cleanName(), parseTeam(), TestValidationHelpers()

## Ambiguous Edges - Review These

- `Development Go multiplayer server` → `Placeholder frontend assets file` [AMBIGUOUS]
  server/assets/placeholder.txt · relation: conceptually_related_to

## Knowledge Gaps

- **48 isolated node(s):** `Hello Kitty portrait`, `Hello Kitty (bangs) portrait`, `Batman portrait`, `Link portrait`, `Morty portrait` (+43 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1167 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **34 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `Weapon Materials` to `Downed`, `Animations`, `Shooting`, `Map`, `Enemy Ai`, `Customization`, `Mp Game`, `Weapon Drops`, `Movement Physics`, `Lineup Avatar`, `Impacts`, `Third Person Avatar Pose`, `Revive Hands`, `Armor Viewmodel`, `Remote Players`, `Bomb`, `Traversal Pose`, `Death Cam`, `Armor Pickups`, `Hud`, `Traversal`, `Grenades`, `Map 2`, `Spectate`, `Armor`, `Third Person Camera`, `Third Person Aim`, `Loadout Preview`, `Textures`, `Lineup Slots`, `Quality`, `Grenade Effects`, `Corpses`, `Glass`, `Hit Reactions`, `Pings`, `Package`, `Loop`, `Third Person Avatar`, `Lineup Environment`, `Enemies`, `View Mode`, `Vitals Overlay`, `Revive Markers`, `Weapon Update.Test`, `Scope`, `Corpses.Test`, `Touch Controls`, `Materials`, `Grenade Drops`, `Downed Pose`, `Enemy Rig`, `Lighting`, `Glass.Test`, `Package 3`?**
  _High betweenness centrality (0.132) - this node is a cross-community bridge._
- **What connects `Hello Kitty portrait`, `Hello Kitty (bangs) portrait`, `Batman portrait` to the rest of the system?**
  _48 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Downed` be split into smaller, more focused modules?**
  _Cohesion score 0.050883898709985664 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `Downed` to `Foundry`, `Protocol`, `Weapon Materials`, `Animations`, `Shooting`, `Loadout 2`, `Enemy Ai`, `Client`, `Customization`, `Weapon Drops`, `Movement Physics`, `Lineup Avatar`, `Matchmaking`, `Impacts`, `Validate`, `Lobby View`, `Remote Players`, `Round Hud`, `Bomb`, `Traversal Pose`, `Death Cam`, `Armor Pickups`, `Traversal`, `Map 2`, `Spectate`, `Armor`, `Third Person Camera`, `Transport`, `Third Person Aim`, `Loadout Preview`, `Textures`, `Grenades 2`, `Voice`, `Lineup Slots`, `Quality`, `Vitals`, `Hit Reactions`, `Menu Stage`, `Pings`, `Multiplayer.Test`, `Lineup Plate`, `Player Card`, `Package`, `Loop`, `Definitions`, `Inventory`, `Minimap`, `Jungle`, `Fps Counter`, `Enemies`, `Store.Test`, `Shell.Test`, `Compile Go`, `View Mode`, `Vitals Overlay`, `Revive Markers`, `Weapon Update.Test`, `Scope`, `Vite.Config`, `Audio`, `Downtown 2`, `Corpses.Test`, `Touch Controls`, `Grenade Drops`, `Loadout Window`, `Mp Game.Test`, `Character Panel`, `Enemy Rig`, `Bomb Sites`, `Traversal View`, `Glass.Test`, `Toast`, `Constants`, `Settings Panel.Test`?**
  _High betweenness centrality (0.118) - this node is a cross-community bridge._
- **Should `Protocol` be split into smaller, more focused modules?**
  _Cohesion score 0.04945201817695803 - nodes in this community are weakly interconnected._
- **Why does `Host` connect `Host` to `Protocol`, `Inventory`, `Client`, `Host Bomb.Test`, `Validate`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._

### Low-confidence Hints

_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Development Go multiplayer server` and `Placeholder frontend assets file`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
