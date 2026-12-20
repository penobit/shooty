# Graph Report - shooty (2026-12-20)

## Corpus Check

- 133 files · ~280,682 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary

- 3741 nodes · 10315 edges · 169 communities (136 shown, 33 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 396 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)

- Bomb
- Protocol
- Host
- Animations
- Firearms
- Map
- Weapon Actions
- Weapon Drops
- Grenades
- Lineup Avatar
- Grenade Effects
- Third Person Aim
- Mp Game
- Multiplayer
- Revive Hands
- Quality
- View Mode
- Third Person Avatar Pose
- Readme
- Actions
- Enemy Ai
- Remote Players
- Armor Viewmodel
- Validate
- Movement Physics
- Loadout
- Store
- Traversal Pose
- Rooms
- Traversal
- Audio.Test
- Lobby View
- Hud
- Room Geometry
- Third Person Camera
- Game Rooms Test
- Multiplayer 2
- Death Cam
- Transport
- Map 2
- Spectate
- Textures
- Menu Stage
- Round Hud
- Third Person Avatar
- Lineup Slots
- Loop
- Armor
- Package
- Downed
- Weapons
- Pings
- Downtown
- Multiplayer.Test
- Matchmaking
- Corpses
- Glass
- Customization
- Hit Reactions
- Types
- Session
- Session Host.Test
- Loadout Panel
- Player Card
- Player Vitals
- Mp Game.Test
- Inventory
- Lineup Plate
- Lineup
- Shell
- Maps
- Lineup Avatar 2
- Geometry
- Audio
- Lineup Stage
- Lineup Environment
- Loadout Panel 2
- Lan Server
- Game Rooms 2
- Tsconfig
- Game Rooms 3
- Minimap
- Validate 2
- Map 3
- Impacts
- Client
- Host Bomb.Test
- Menu Stage 2
- Bunker
- Voice
- Shell.Test
- Types 2
- Traversal Hands
- Protocol 2
- Compile Go
- Store.Test
- Session 2
- Revive Markers
- Vite.Config
- Vitals
- Armor Pickups
- Corpses.Test
- Loadout Preview
- Settings Panel
- Round Hud 2
- Definitions
- Downtown 2
- Character Panel
- Materials
- Vitals Overlay
- Downed 2
- Voice.Test
- Package 2
- Lan Server.Test
- Impacts 2
- Weapon Icon
- Room Browser
- Multiplayer Loader
- Host Extra.Test
- Downed Pose
- Hold Action Prompt
- Compile
- Impacts 3
- Store 2
- Enemy Rig
- Armor Meter
- Dialog Picker
- Match Search
- Impacts 4
- Bomb Sites
- Corpses 2
- Traversal Path
- Lobby View 2
- .Oxlintrc
- Lighting
- Enemy
- Corpses 3
- Armor Bar
- Toast
- Jungle
- Hud.Test
- Multiplayer 3
- Hold Action
- Session Lifecycle.Test
- Session Rooms.Test
- Readme 2
- Icons
- Host.Test
- Hello Kitty
- Multiplayer 4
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

1. `vitest` - 154 edges
2. `three` - 128 edges
3. `Host` - 105 edges
4. `TeamId` - 55 edges
5. `gameRoom` - 50 edges
6. `game` - 45 edges
7. `Session` - 39 edges
8. `player` - 38 edges
9. `camera` - 37 edges
10. `bind()` - 35 edges

## Surprising Connections (you probably didn't know these)

- `Placeholder frontend assets file` --conceptually_related_to--> `Development Go multiplayer server` [AMBIGUOUS]
  server/go/assets/placeholder.txt → README.md
- `Entry` --references--> `RoomListing` [EXTRACTED]
  server/lan-server.ts → js/net/protocol.ts
- `Room` --references--> `Host` [EXTRACTED]
  server/game-rooms.ts → js/net/host.ts
- `sanitizeListing()` --calls--> `isCameraMode()` [EXTRACTED]
  server/lan-server.ts → js/net/protocol.ts
- `sanitizeListing()` --calls--> `isGameMode()` [EXTRACTED]
  server/lan-server.ts → js/net/protocol.ts

## Import Cycles

- 2-file cycle: `js/systems/traversal-path.ts -> js/systems/traversal.ts -> js/systems/traversal-path.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/ads.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 3-file cycle: `js/entities/glass.ts -> js/world/collision.ts -> js/world/map.ts -> js/entities/glass.ts`
- 3-file cycle: `js/systems/enemy-ai.ts -> js/systems/game-flow.ts -> js/systems/grenades.ts -> js/systems/enemy-ai.ts`
- 3-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/ads.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/downed.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/downed.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/weapon-update.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/weapon-drops.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/weapon-inspect.ts -> js/systems/ads.ts`
- 3-file cycle: `js/systems/input.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/armor.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/armor.ts`
- 3-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`

## Hyperedges (group relationships)

- **Multiplayer session flow** — multiplayer_lobby_flow, multiplayer_room_owner, multiplayer_bots, multiplayer_quick_match [INFERRED 0.75]

## Communities (169 total, 33 thin omitted)

### Community 0 - "Bomb"

Cohesion: 0.05
Nodes (64): _inverse, _offset, SpatialSource, toListenerSpace(), camera, FOG_COLOR, beepInterval(), bindBombHold() (+56 more)

### Community 1 - "Protocol"

Cohesion: 0.06
Nodes (65): LogConn, pose, SITES, pose, room(), HostConn, HostOptions, conn() (+57 more)

### Community 2 - "Host"

Cohesion: 0.07
Nodes (3): Host, otherTeam(), ClientMsg

### Community 3 - "Animations"

Cohesion: 0.05
Nodes (61): bodyOffset, ensureModel(), hideSlideLegs(), legs, pitchAxis, updateSlideLegs(), getDualPistols(), getWeaponRestPosition() (+53 more)

### Community 4 - "Firearms"

Cohesion: 0.10
Nodes (48): addHands(), at(), ball(), cyl(), rbox(), segment(), UP, buildAK47() (+40 more)

### Community 5 - "Map"

Cohesion: 0.04
Nodes (60): getWeaponDropPositionAt(), addMesh(), addProp(), addRotatedBoxCollider(), applyAtmosphere(), applyMap(), asphaltMat, barrierMat (+52 more)

### Community 6 - "Weapon Actions"

Cohesion: 0.09
Nodes (48): finishWeaponHandSwitch(), createMagAmmo(), createWeaponState(), game, getEquippedWeapon(), initialLoadout, getAds(), HIP_FOV (+40 more)

### Community 7 - "Weapon Drops"

Cohesion: 0.06
Nodes (52): isLoadoutWindowOpen(), openRespawnLoadout(), startLoadoutWindow(), stopLoadoutWindow(), tickLoadoutWindow(), exitGameControl(), isTouchDevice(), requestGameControl() (+44 more)

### Community 8 - "Grenades"

Cohesion: 0.07
Nodes (46): updateGlass(), damagePlayer(), updateDeathSequence(), _a, addGrenade(), applyHeDamage(), arm, _b (+38 more)

### Community 9 - "Lineup Avatar"

Cohesion: 0.04
Nodes (52): ARM, EnemyRenderResources, EnemyUserData, FLASH_FRONT_GEO, FLASH_SIDE_GEO, HitZone, LEG, renderResources (+44 more)

### Community 10 - "Grenade Effects"

Cohesion: 0.05
Nodes (48): Blast, blasts, blindLocalPlayer(), canBodyGeo, clearGrenadeEffects(), cloudDensity(), clouds, fireballGeo (+40 more)

### Community 11 - "Third Person Aim"

Cohesion: 0.08
Nodes (43): damageGlass(), alertEnemiesNear(), alertEnemy(), mpReportShot(), getRecoilKick(), getSpreadScale(), getViewAngles(), kickScale() (+35 more)

### Community 12 - "Mp Game"

Cohesion: 0.08
Nodes (46): getWeaponHandScale(), getAvatarPosition(), onStoreChange(), clearGrenadeDrops(), setGrenadePickupSender(), syncGrenadeDrops(), f, cancelGrenadeThrow() (+38 more)

### Community 13 - "Multiplayer"

Cohesion: 0.09
Nodes (48): CAMERA_MODES, getPrefs(), updatePrefs(), getVoiceChat(), openSettingsDialog(), backToMainMenu(), buildCameraPicker(), buildGameModePicker() (+40 more)

### Community 14 - "Revive Hands"

Cohesion: 0.06
Nodes (42): addBatmanGauntlet(), addHandDetails(), buildHand(), AddHandsOptions, buildWeaponPalm(), handDetails, areReviveHandsVisible(), bomb (+34 more)

### Community 15 - "Quality"

Cohesion: 0.07
Nodes (45): applyQuality(), applyStoredQuality(), applySun(), FPS_KEY, getQualityName(), isBoolean(), isFpsShown(), isQualityName() (+37 more)

### Community 16 - "View Mode"

Cohesion: 0.08
Nodes (34): enemies, player, PlayerState, DOWNED_SPEED_MUL, setLocalDownedFlag(), addEnemy(), h, makeEnemy() (+26 more)

### Community 17 - "Third Person Avatar Pose"

Cohesion: 0.05
Nodes (47): AIR_FALL_EXT_L, AIR_FALL_EXT_R, AIR_FALL_L, AIR_FALL_R, AIR_RISE_L, AIR_RISE_R, airJoint(), dqTmp (+39 more)

### Community 18 - "Readme"

Cohesion: 0.05
Nodes (47): game-fps-counter element (hidden by default), game-hud element, game-menu element (id msg), Shooty game page (index.html), game-scope element, js/main.ts module entry point, assets/styles.css stylesheet, touch-controls element (+39 more)

### Community 19 - "Actions"

Cohesion: 0.19
Nodes (6): gameMember, gameRoom, gameRound, holdAction, distance(), TestPlantAndDefuse()

### Community 20 - "Enemy Ai"

Cohesion: 0.07
Nodes (41): raycaster, setEnemyHitFlash(), selectWorldPistolMuzzle(), animateWalk(), armIK(), AXIS_X, AXIS_Y, canSeePlayer() (+33 more)

### Community 21 - "Remote Players"

Cohesion: 0.10
Nodes (40): scene, TEAM_COLORS, advanceTraversal(), applyAvatarStyle(), avatarDamaged(), avatars, avatarShot(), breakWindowIfReached() (+32 more)

### Community 22 - "Armor Viewmodel"

Cohesion: 0.05
Nodes (40): bone(), buildHand(), _dir, _f, FINGER_LEN, _g, _gf, _gp (+32 more)

### Community 23 - "Validate"

Cohesion: 0.16
Nodes (36): base, host(), cleanName(), isFirearmKey(), isHoldActionKind(), isRecord(), isRoundEndReason(), isRoundPhase() (+28 more)

### Community 24 - "Movement Physics"

Cohesion: 0.09
Nodes (37): shatterGlassAt(), accelerateToward(), AIR_ACCEL, airAccelerate(), applyFriction(), applyLanding(), COYOTE_TIME, createLandingState() (+29 more)

### Community 25 - "Loadout"

Cohesion: 0.12
Nodes (29): storeState, loadoutWithKit(), StatDefinition, FIREARM_CATALOG, FIREARM_CATEGORIES, FIREARM_KEYS, FirearmCategory, FirearmEntry (+21 more)

### Community 27 - "Store"

Cohesion: 0.08
Nodes (35): CameraMode, currentStore(), freshQualityModule(), migrateLegacyCamos(), DEFAULT_EMBLEM, defaultProfile(), isNetMode(), isRecord() (+27 more)

### Community 28 - "Traversal Pose"

Cohesion: 0.07
Nodes (34): applyTraversalPose(), blendLeg(), blendQuat(), clearRoll(), CLIMB_KEYS, eulerTmp, gripLedge(), gripWeight() (+26 more)

### Community 29 - "Rooms"

Cohesion: 0.10
Nodes (14): gameSocketHandler, peer, peerDirectory, queuedSignal, roomDirectory, roomEntry, roomListing, websocketGameSocket (+6 more)

### Community 30 - "Traversal"

Cohesion: 0.09
Nodes (27): BODY_SAMPLES, bodyTopAt(), clamp01(), CLIMB_MAX_HEIGHT, detectTraversal(), farEnd(), free(), FeetPosition (+19 more)

### Community 31 - "Audio.Test"

Cohesion: 0.07
Nodes (11): audio, calls, fixtures, setup, GameFpsCounterElement, GameHudElement, loaded, GameMenuElement (+3 more)

### Community 32 - "Lobby View"

Cohesion: 0.12
Nodes (27): MAPS, GAME_MODE_NAMES, LOBBY_COUNTDOWN_MS, CAMERA_LABELS, errText(), formatClock(), formatElapsed(), goalText() (+19 more)

### Community 33 - "Hud"

Cohesion: 0.09
Nodes (34): ammoEl, armorBreakEl, crosshairEl, dmgDirRoot, DmgMarker, dmgMarkers, enemyCountEl, hitMarkerEl (+26 more)

### Community 34 - "Room Geometry"

Cohesion: 0.11
Nodes (14): Box, Cylinder, inside(), inSlab(), rampHeight(), Rect, RoomGeometry, add() (+6 more)

### Community 35 - "Third Person Camera"

Cohesion: 0.10
Nodes (27): adsSpring, approach(), boom, castDir, castFraction(), desired, forward, getThirdPersonCameraCloseness() (+19 more)

### Community 36 - "Game Rooms Test"

Cohesion: 0.13
Nodes (26): fakeGameSocket, newGameRooms(), sendGame(), TestGameRoomCreateJoinAndOwnerTransfer(), TestGameRoomLobbyControls(), TestGameRoomRejectsDuplicateIdentity(), TestGameSocketCreate(), main() (+18 more)

### Community 37 - "Multiplayer 2"

Cohesion: 0.10
Nodes (29): getLoadout(), startRoomVoice(), stopRoomVoice(), backToLobby(), buildOverlays(), clearLobbyWidgets(), connect(), copyInvite() (+21 more)

### Community 38 - "Death Cam"

Cohesion: 0.10
Nodes (29): awayDir, isDeathCamActive(), isDeathCamComplete(), lookAt, Phase, resetDeathCam(), setKillerLabel(), smooth() (+21 more)

### Community 39 - "Transport"

Cohesion: 0.12
Nodes (17): FakeSocket, welcome(), createPeer(), describePeerError(), errKind(), loadPeerModule(), NET_TIMEOUT_MS, NetError (+9 more)

### Community 40 - "Map 2"

Cohesion: 0.14
Nodes (24): createEnemy(), ENEMY_ARMOR, findSpawnSpot(), SPAWN_DISTANCES, spawnEnemies(), SpawnSpot, displayHeldFirearm, world (+16 more)

### Community 41 - "Spectate"

Cohesion: 0.14
Nodes (26): FirstPersonView, getAvatarList(), candidates(), cycleSpectateTarget(), desired, getSpectateTargetId(), lookAt, lookMatrix (+18 more)

### Community 42 - "Textures"

Cohesion: 0.16
Nodes (23): getQuality(), buildMaps(), canvasOf(), clamp01(), fbm(), makeBrickTexture(), makeCheckerTexture(), makeConcreteFloorMaps() (+15 more)

### Community 43 - "Menu Stage"

Cohesion: 0.12
Nodes (8): createMiniPlate(), hasTeam(), isTeamLobby(), lobbyLayout(), lobbyTeam(), MenuStage, updateMiniPlate(), webglLikelyAvailable()

### Community 44 - "Round Hud"

Cohesion: 0.14
Nodes (25): QuickMatchPrefs, BOMB_ROUNDS, GameMode, PlayerInfo, TEAM_NAMES, SessionOptions, aliveCounts(), bombView() (+17 more)

### Community 45 - "Third Person Avatar"

Cohesion: 0.14
Nodes (25): WeaponState, getProfile(), EnemyUserData, aimTmp, bodyAim, expK(), getThirdPersonAvatarState(), ledgeScratch (+17 more)

### Community 46 - "Lineup Slots"

Cohesion: 0.15
Nodes (23): assignSlots(), assignTeamSlots(), layoutSlots(), MAX_VISIBLE_SLOTS, SEAT_ORDER, slotEntrySide(), SlotLayout, SlotMember (+15 more)

### Community 47 - "Loop"

Cohesion: 0.10
Nodes (16): renderer, boot(), booted, calls, updateHandStyle(), initStore(), createUpdateHandler(), animate() (+8 more)

### Community 48 - "Armor"

Cohesion: 0.15
Nodes (26): ARMOR_USE_TIME, ArmorPickup, cancelArmorUse(), canUseArmorPlate(), collectPickup(), cue, finishArmorUse(), getArmorLower() (+18 more)

### Community 49 - "Package"

Cohesion: 0.10
Nodes (27): dependencies, dexie@^4.4.7, peerjs@^1.5.5, three@0.160.0, devDependencies, fake-indexeddb@^6.2.9, jsdom@^31.0.1, @types/bun@^1.4.5 (+19 more)

### Community 50 - "Downed"

Cohesion: 0.14
Nodes (22): Binding, bleedLeft(), canActLocally(), collectReviveMarkers(), DownedPlayer, downedPlayers, getDownedPlayers(), getLocalDownedStatus() (+14 more)

### Community 51 - "Weapons"

Cohesion: 0.15
Nodes (17): dropPosition, grenadeDrop, pose, weaponDrop, weaponInventory, eyeY(), poseNumber(), canTargetDrop() (+9 more)

### Community 52 - "Pings"

Cohesion: 0.15
Nodes (19): castImpactRay(), getImpactTargets(), PingTarget, getAvatar(), sendMultiplayerPing(), acceptPing(), clearPings(), direction (+11 more)

### Community 53 - "Downtown"

Cohesion: 0.09
Nodes (25): BUILDING_A, BUILDING_B, BUILDING_C, BUILDING_D, BUILDING_E, BuildingParts, BUILDINGS, BuildingSpec (+17 more)

### Community 54 - "Multiplayer.Test"

Cohesion: 0.09
Nodes (13): Emitter, Events, MatchSearch, act(), enterLobby(), hooks, hud, lineupState (+5 more)

### Community 55 - "Matchmaking"

Cohesion: 0.12
Nodes (15): defaultDeps, findMatch(), fail(), poll(), settle(), status(), MatchmakingDeps, MatchmakingStatus (+7 more)

### Community 56 - "Corpses"

Cohesion: 0.08
Nodes (25): AXES, Body, ContactPoint, Corpse, CorpseDebugBody, corpses, Joint, ju (+17 more)

### Community 57 - "Glass"

Cohesion: 0.11
Nodes (23): addShard(), blastGlass(), buildFragments(), clearGlass(), createGlassPane(), GLASS_GRAVITY, GlassPane, glassTargets (+15 more)

### Community 58 - "Customization"

Cohesion: 0.13
Nodes (17): LEGACY_CAMO_IDS, computeRanges(), rawStats(), statValueLabel(), WeaponStats, weaponStats(), CAMO_KEYS, CamoDefinition (+9 more)

### Community 59 - "Hit Reactions"

Cohesion: 0.12
Nodes (22): Applied, applyDip(), applyHitReaction(), applyRotation(), _axis, Channel, channel(), classify() (+14 more)

### Community 60 - "Types"

Cohesion: 0.20
Nodes (16): AudioPosition, sounds, ar, baseByCategory, getWeaponSprintMultiplier(), zoneDamage(), knife, pistol (+8 more)

### Community 62 - "Session Host.Test"

Cohesion: 0.14
Nodes (15): LobbyState, createRoom(), config, FakeSocket, lobby, joinRoom(), config, lobby (+7 more)

### Community 63 - "Loadout Panel"

Cohesion: 0.18
Nodes (7): currentLoadout(), el(), buildGrenadeIcon(), buildKitIcon(), LoadoutPanelElement, LoadoutSummaryElement, weapon()

### Community 64 - "Player Card"

Cohesion: 0.12
Nodes (13): buildEmblem(), closeDialog(), EMBLEM_IDS, EmblemId, EMBLEMS, EmblemShape, isEmblemId(), NAME_MAX (+5 more)

### Community 65 - "Player Vitals"

Cohesion: 0.19
Nodes (19): DOWNED_MAX_HIT, MAX_ARMOR_HP, MAX_HP, PLATE_ARMOR, REGEN_DELAY_MS, REGEN_PER_SEC, clamp(), damageLocalPlayer() (+11 more)

### Community 66 - "Mp Game.Test"

Cohesion: 0.11
Nodes (18): getAvatarTeam(), getMpGameMode(), getMultiplayerOpponents(), isFriendly(), isFriendlyTeam(), mpRegisterHit(), begin(), f (+10 more)

### Community 67 - "Inventory"

Cohesion: 0.18
Nodes (14): canTargetDrop(), defaultDropPosition(), getPoseEyeY(), isWalkingOverDrop(), drop, pose, DroppedWeapon, getDualPistolHand() (+6 more)

### Community 68 - "Lineup Plate"

Cohesion: 0.15
Nodes (17): createLobbyLineup(), LineupStageFactory, placePlate(), createMemberPlate(), createOpenPlate(), createSilhouette(), PlateInfo, setOpenPlateSearching() (+9 more)

### Community 69 - "Lineup"

Cohesion: 0.18
Nodes (3): lineupTeam(), LobbyLineup, LobbyLineupElement

### Community 70 - "Shell"

Cohesion: 0.16
Nodes (14): el(), eventKeyName(), getActiveShell(), isTypingTarget(), MENU_TABS, menuScale(), MenuShell, MenuShellElement (+6 more)

### Community 71 - "Maps"

Cohesion: 0.18
Nodes (13): bombSite, mapDefinition, mapProp, mapRail, mapRamp, mapRect, mapSlab, mapSpawn (+5 more)

### Community 72 - "Lineup Avatar 2"

Cohesion: 0.18
Nodes (3): getEnemyRenderResources(), SkinKey, LineupAvatar

### Community 73 - "Geometry"

Cohesion: 0.20
Nodes (10): geometryBox, geometryCylinder, ramp, rect, roomGeometry, slab, wall, subtractRect() (+2 more)

### Community 74 - "Audio"

Cohesion: 0.17
Nodes (16): audioCtx, clamp(), getNoiseBuffer(), GunshotOptions, outputNode(), playGunshot(), noise(), playNoise() (+8 more)

### Community 76 - "Lineup Environment"

Cohesion: 0.15
Nodes (12): buildEnvironment(), accent(), box(), buildEnvMap(), crate(), keep(), line(), mesh() (+4 more)

### Community 77 - "Loadout Panel 2"

Cohesion: 0.16
Nodes (16): choiceName(), closeDialog(), closeLoadoutDialog(), KIT_ICON_PATHS, Inspect, LoadoutSlot, bindArrowNavigation(), bindMatchNavigation() (+8 more)

### Community 78 - "Lan Server"

Cohesion: 0.11
Nodes (13): Entry, GameData, lanUrls(), parseNet(), PeerData, PeerEntry, PHASES, QueuedSignal (+5 more)

### Community 79 - "Game Rooms 2"

Cohesion: 0.16
Nodes (5): GameRooms, GameSocket, config, rooms, Socket

### Community 80 - "Tsconfig"

Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, esModuleInterop, isolatedModules, lib, module, moduleResolution, noEmit (+11 more)

### Community 81 - "Game Rooms 3"

Cohesion: 0.19
Nodes (10): gameRooms, gameSocket, lobbyState, playerInfo, roomConfig, gameError(), canStartLobby(), configOf() (+2 more)

### Community 82 - "Minimap"

Cohesion: 0.15
Nodes (13): getMpRound(), getPings(), dot(), dpr, GameMinimapElement, getMinimap(), hex(), screenDot() (+5 more)

### Community 83 - "Validate 2"

Cohesion: 0.16
Nodes (13): firearm, TestLoadoutValidation(), validCustomization(), validLoadout(), values(), boundedNumber(), cleanName(), parsePose() (+5 more)

### Community 84 - "Map 3"

Cohesion: 0.20
Nodes (13): ENEMY_COUNT, HALF, MAP_SIZE, WALL_H, blocksWorldMove(), collidesWithWall(), wallPenetration(), collidesWithPlatform() (+5 more)

### Community 85 - "Impacts"

Cohesion: 0.12
Nodes (16): acquireParticle(), Decal, decalQuat, decalRoll, freeDecals, freeParticles, getParticleGeometry(), Impact (+8 more)

### Community 86 - "Client"

Cohesion: 0.17
Nodes (5): Client, newPlayerId(), NetMode, MatchCardInfo, Room

### Community 87 - "Host Bomb.Test"

Cohesion: 0.15
Nodes (8): conn(), setup(), advance(), goLive(), join(), join(), conn(), setup()

### Community 88 - "Menu Stage 2"

Cohesion: 0.16
Nodes (11): LineupMember, BODY_CLASS, FADE_MS, MenuStageElement, MenuStageFactory, MenuStageRenderer, mountMenuStage(), placePlate() (+3 more)

### Community 89 - "Bunker"

Cohesion: 0.20
Nodes (9): BUNKER, BUNKER_INTERIOR, COURTYARD, COURTYARD_INTERIOR, FOUNDRY, FOUNDRY_INTERIOR, border(), lowWall() (+1 more)

### Community 91 - "Shell.Test"

Cohesion: 0.15
Nodes (10): MenuStageMode, msg, stage, MenuAction, MenuLayout, MenuScreen, MenuTab, f (+2 more)

### Community 92 - "Types 2"

Cohesion: 0.13
Nodes (10): floor, windowDef, BombSiteDef, GroundRect, MapStyle, MapTheme, PropKind, SlabOpening (+2 more)

### Community 93 - "Traversal Hands"

Cohesion: 0.15
Nodes (15): areTraversalHandsVisible(), forward, gripPoint, HandPose, leftArm, leftHand, place(), plantedHandPose() (+7 more)

### Community 95 - "Compile Go"

Cohesion: 0.17
Nodes (5): SKIN_KEYS, args, root, windows, startGoServer()

### Community 96 - "Store.Test"

Cohesion: 0.14
Nodes (7): DB_NAME, defaultPrefs(), flushStore(), resetStoreForTests(), StoreSection, fakeLocalStorage(), reload()

### Community 97 - "Session 2"

Cohesion: 0.15
Nodes (9): TeamId, Avatar, RosterEntry, BombBinding, ReviveCandidate, ReviveViewer, SpectateBinding, SpectateCandidate (+1 more)

### Community 98 - "Revive Markers"

Cohesion: 0.23
Nodes (12): clearReviveMarkers(), createMarker(), disposeMarker(), draw(), getReviveMarkerIds(), Marker, markers, markerScale() (+4 more)

### Community 99 - "Vite.Config"

Cohesion: 0.17
Nodes (7): isTestFile(), characterPortraits(), lanPlugin(), lanPort, multiplayerProxy, safeGameHmr(), startProxiedLan()

### Community 100 - "Vitals"

Cohesion: 0.24
Nodes (8): damageResult, vitals, applyDamage(), applyDownedDamage(), applyPlate(), finiteDamage(), regenerate(), TestVitals()

### Community 101 - "Armor Pickups"

Cohesion: 0.18
Nodes (11): coverMat, createArmorPickupMesh(), panelGeo, panelMat, plateGeo, ridgeGeo, ridgeMat, rimGeo (+3 more)

### Community 102 - "Corpses.Test"

Cohesion: 0.18
Nodes (13): disposeEnemyModel(), clearCorpses(), getCorpseDebug(), removeCorpse(), syncCorpse(), f, FakeMaterial, makeRig() (+5 more)

### Community 103 - "Loadout Preview"

Cohesion: 0.26
Nodes (3): gunsmithExtent(), LoadoutWeaponPreviewElement, webglAvailable()

### Community 104 - "Settings Panel"

Cohesion: 0.34
Nodes (3): el(), SettingsPanelElement, show()

### Community 106 - "Definitions"

Cohesion: 0.44
Nodes (7): DEFAULT_MAP, isMapKey(), MAP_KEYS, getSelectedMapKey(), setSelectedMap(), MapKey, buildMapPicker()

### Community 107 - "Downtown 2"

Cohesion: 0.18
Nodes (10): DOWNTOWN, makeBuilding(), pushWall(), wallAlong(), segmentsBetween(), BUILDING_FOOTPRINTS, Rect, windowRanges() (+2 more)

### Community 108 - "Character Panel"

Cohesion: 0.23
Nodes (5): DEFAULT_SKIN, isSkinKey(), SKINS, buildCharacterPanel(), CharacterPanelElement

### Community 109 - "Materials"

Cohesion: 0.26
Nodes (10): buildTextures(), createEnemyMaterials(), EnemyMaterials, EnemyTextures, getTextures(), makeCanvas(), makeTexture(), smooth() (+2 more)

### Community 110 - "Vitals Overlay"

Cohesion: 0.24
Nodes (10): LOW_HEALTH_FRACTION, bloodAmount(), desaturation(), apply(), getCanvas(), isLocalDownedVisual(), resetVitalsEffects(), setLocalDownedVisual() (+2 more)

### Community 111 - "Downed 2"

Cohesion: 0.21
Nodes (8): setAvatarDowned(), bindDowned(), markDowned(), playDownedCue(), playRevivedCue(), resetAll(), setLocalDowned(), unmark()

### Community 112 - "Voice.Test"

Cohesion: 0.21
Nodes (5): Call, Connection, FakePeer, setup(), VoiceMode

### Community 113 - "Package 2"

Cohesion: 0.17
Nodes (12): scripts, build, compile, compile:go, compile:go:windows, compile:windows, dev, format (+4 more)

### Community 114 - "Lan Server.Test"

Cohesion: 0.20
Nodes (4): freePort(), listing, start(), sockets

### Community 115 - "Impacts 2"

Cohesion: 0.22
Nodes (9): clearImpacts(), DECAL_CAP, DECAL_LIFE, decals, impacts, PARTICLE_POOL_SIZE, up, deps (+1 more)

### Community 116 - "Weapon Icon"

Cohesion: 0.27
Nodes (10): buildKnife(), buildHeadshotIcon(), buildWeaponIcon(), camera, getRenderer(), scene, urls, weaponFallbackLabel() (+2 more)

### Community 117 - "Room Browser"

Cohesion: 0.31
Nodes (3): RoomListing, RoomBrowserConfig, RoomBrowserElement

### Community 118 - "Multiplayer Loader"

Cohesion: 0.25
Nodes (10): registerMenuHooks(), registerTabHandler(), ACTION_IDS, ensureLoaded(), multiplayerMenuActions(), MultiplayerModule, openMultiplayer(), prefetchMultiplayer() (+2 more)

### Community 119 - "Host Extra.Test"

Cohesion: 0.20
Nodes (3): makeHost(), MockConn, pose

### Community 120 - "Downed Pose"

Cohesion: 0.40
Nodes (9): applyDownedPose(), applyRevivePose(), blendLeg(), blendQuat(), DOWNED_ROLL, eulerTmp, leanTorso(), lerpTo() (+1 more)

### Community 121 - "Hold Action Prompt"

Cohesion: 0.27
Nodes (4): getHoldActionPrompt(), HoldActionPromptElement, HoldPromptState, HoldPromptTone

### Community 122 - "Compile"

Cohesion: 0.24
Nodes (7): build, entries, entry, filesIn(), imports, compileOptions(), options

### Community 123 - "Impacts 3"

Cohesion: 0.31
Nodes (8): addDecal(), DECAL_FADE, getDecalGeometry(), releaseDecal(), releaseParticle(), tmp, UP, updateImpacts()

### Community 124 - "Store 2"

Cohesion: 0.36
Nodes (8): applyStoredLoadout(), setKit(), storedLoadout(), emit(), persist(), putSection(), setLoadout(), setSetting()

### Community 125 - "Enemy Rig"

Cohesion: 0.28
Nodes (7): DOWN, lookQuat(), _m, solveArm(), UP, _x, _y

### Community 126 - "Armor Meter"

Cohesion: 0.31
Nodes (5): ArmorMeterElement, flashArmorMeterBreak(), getMeter(), SEGMENTS, setArmorMeter()

### Community 127 - "Dialog Picker"

Cohesion: 0.28
Nodes (4): buildDialogPicker(), ChoicePickerElement, DialogPickerConfig, DialogPickerOption

### Community 129 - "Impacts 4"

Cohesion: 0.50
Nodes (8): emit(), particleScale(), randomUnit(), reflectedVelocity(), spawnFlesh(), spawnGlass(), spawnImpact(), spawnWorld()

### Community 130 - "Bomb Sites"

Cohesion: 0.43
Nodes (6): centroid(), getBombSites(), clamp(), site(), MapDefinition, BOMB_SITE_RADIUS

### Community 131 - "Corpses 2"

Cohesion: 0.39
Nodes (8): killEnemy(), boot(), localX(), shinPts(), makeBody(), makeJoint(), ownerBody(), V()

### Community 132 - "Traversal Path"

Cohesion: 0.46
Nodes (7): clamp01(), ledgeFeet, ledgeRelativeToFeet(), LedgeTarget, sampleTraversalFeet(), smooth(), smoothRange()

### Community 134 - ".Oxlintrc"

Cohesion: 0.25
Nodes (7): categories, correctness, ignorePatterns, plugins, rules, typescript/no-explicit-any, $schema

### Community 135 - "Lighting"

Cohesion: 0.29
Nodes (6): LampFixture, LAMPS, pointLights, setLampRing(), sun, SUN_DIR

### Community 136 - "Enemy"

Cohesion: 0.43
Nodes (5): buildEnemyModel(), add(), hAdd(), makeArm(), makeLeg()

### Community 137 - "Corpses 3"

Cohesion: 0.38
Nodes (7): applyImpulse(), collideGround(), collidePair(), collideWalls(), limitJoint(), solveJoint(), step()

### Community 138 - "Armor Bar"

Cohesion: 0.48
Nodes (4): ArmorProgressElement, getBar(), hideArmorBar(), setArmorBar()

### Community 140 - "Jungle"

Cohesion: 0.40
Nodes (4): JUNGLE, JUNGLE_PROPS, JUNGLE_WALLS, PropDef

### Community 141 - "Hud.Test"

Cohesion: 0.47
Nodes (5): action(), actionLabels(), labels(), fixtures, shell()

### Community 142 - "Multiplayer 3"

Cohesion: 0.40
Nodes (6): playerTable(), rankedTable(), renderScoreboard(), setScoreboard(), standings(), teamTable()

### Community 143 - "Hold Action"

Cohesion: 0.40
Nodes (3): HoldAction, HoldActionKind, HoldActionSender

### Community 146 - "Readme 2"

Cohesion: 0.50
Nodes (4): Runtime-generated textures, Procedural character and weapon models, Static game assets, Synthesized audio

## Ambiguous Edges - Review These

- `Development Go multiplayer server` → `Placeholder frontend assets file` [AMBIGUOUS]
  server/go/assets/placeholder.txt · relation: conceptually_related_to

## Knowledge Gaps

- **47 isolated node(s):** `assets/styles.css stylesheet`, `game-fps-counter element (hidden by default)`, `game-hud element`, `game-menu element (id msg)`, `game-scope element` (+42 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1198 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **33 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `Firearms` to `Bomb`, `Animations`, `Traversal Path`, `Map`, `Weapon Actions`, `Lighting`, `Grenades`, `Lineup Avatar`, `Grenade Effects`, `Third Person Aim`, `Mp Game`, `Weapon Drops`, `Revive Hands`, `Quality`, `View Mode`, `Third Person Avatar Pose`, `Hud.Test`, `Enemy Ai`, `Remote Players`, `Armor Viewmodel`, `Movement Physics`, `Store`, `Traversal Pose`, `Traversal`, `Audio.Test`, `Hud`, `Room Geometry`, `Third Person Camera`, `Death Cam`, `Map 2`, `Spectate`, `Textures`, `Third Person Avatar`, `Lineup Slots`, `Loop`, `Armor`, `Package`, `Downed`, `Pings`, `Corpses`, `Glass`, `Customization`, `Hit Reactions`, `Lineup Environment`, `Map 3`, `Impacts`, `Types 2`, `Traversal Hands`, `Revive Markers`, `Armor Pickups`, `Corpses.Test`, `Loadout Preview`, `Materials`, `Impacts 2`, `Weapon Icon`, `Downed Pose`, `Impacts 3`, `Enemy Rig`?**
  _High betweenness centrality (0.112) - this node is a cross-community bridge._
- **What connects `assets/styles.css stylesheet`, `game-fps-counter element (hidden by default)`, `game-hud element` to the rest of the system?**
  _47 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Bomb` be split into smaller, more focused modules?**
  _Cohesion score 0.050543637966500146 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `Audio.Test` to `Bomb`, `Protocol`, `Animations`, `Firearms`, `Weapon Actions`, `Weapon Drops`, `Grenades`, `Lineup Avatar`, `Grenade Effects`, `Third Person Aim`, `Mp Game`, `Revive Hands`, `Quality`, `View Mode`, `Enemy Ai`, `Remote Players`, `Validate`, `Movement Physics`, `Loadout`, `Store`, `Traversal Pose`, `Traversal`, `Lobby View`, `Room Geometry`, `Third Person Camera`, `Death Cam`, `Transport`, `Map 2`, `Spectate`, `Textures`, `Round Hud`, `Lineup Slots`, `Loop`, `Armor`, `Package`, `Downed`, `Pings`, `Multiplayer.Test`, `Matchmaking`, `Customization`, `Hit Reactions`, `Types`, `Session Host.Test`, `Player Card`, `Player Vitals`, `Mp Game.Test`, `Inventory`, `Lineup Plate`, `Audio`, `Game Rooms 2`, `Minimap`, `Map 3`, `Menu Stage 2`, `Bunker`, `Shell.Test`, `Types 2`, `Compile Go`, `Store.Test`, `Revive Markers`, `Vite.Config`, `Armor Pickups`, `Corpses.Test`, `Definitions`, `Downtown 2`, `Character Panel`, `Voice.Test`, `Lan Server.Test`, `Impacts 2`, `Host Extra.Test`, `Hold Action Prompt`, `Compile`, `Store 2`, `Enemy Rig`, `Dialog Picker`, `Bomb Sites`, `Armor Bar`, `Toast`, `Jungle`, `Hud.Test`?**
  _High betweenness centrality (0.107) - this node is a cross-community bridge._
- **Should `Protocol` be split into smaller, more focused modules?**
  _Cohesion score 0.057813911472448055 - nodes in this community are weakly interconnected._
- **Why does `TeamId` connect `Session 2` to `Bomb`, `Protocol`, `Host`, `Lineup Avatar`, `Mp Game`, `Multiplayer`, `Remote Players`, `Validate`, `Lobby View`, `Room Geometry`, `Transport`, `Map 2`, `Spectate`, `Round Hud`, `Lineup Slots`, `Downed`, `Session`, `Session Host.Test`, `Lineup Plate`, `Lineup Avatar 2`, `Lineup Stage`, `Client`, `Menu Stage 2`, `Round Hud 2`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._

### Low-confidence Hints

_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Development Go multiplayer server` and `Placeholder frontend assets file`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
