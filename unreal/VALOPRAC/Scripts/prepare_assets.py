"""Run in UE 5.7 Editor via -ExecutePythonScript. Creates original map/material/audio assets."""
import hashlib
import os
import unreal
root = unreal.Paths.project_dir()
assets = unreal.EditorAssetLibrary
assets.make_directory('/Game/Materials')
assets.make_directory('/Game/Maps')
assets.make_directory('/Game/Audio')
assets.make_directory('/Game/Characters')
asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
path = '/Game/Materials/M_Tactical'
material = assets.load_asset(path)
if material is None:
    material = asset_tools.create_asset('M_Tactical', '/Game/Materials', unreal.Material, unreal.MaterialFactoryNew())
    library = unreal.MaterialEditingLibrary
    for name, value, prop in [('Color', unreal.LinearColor(.3,.35,.38,1), unreal.MaterialProperty.MP_BASE_COLOR), ('Emissive', unreal.LinearColor(0,0,0,1), unreal.MaterialProperty.MP_EMISSIVE_COLOR)]:
        expression = library.create_material_expression(material, unreal.MaterialExpressionVectorParameter)
        expression.set_editor_property('parameter_name', name)
        expression.set_editor_property('default_value', value)
        library.connect_material_property(expression, '', prop)
    for name, value, prop in [('Roughness', .6, unreal.MaterialProperty.MP_ROUGHNESS), ('Metallic', 0., unreal.MaterialProperty.MP_METALLIC)]:
        expression = library.create_material_expression(material, unreal.MaterialExpressionScalarParameter)
        expression.set_editor_property('parameter_name', name)
        expression.set_editor_property('default_value', value)
        library.connect_material_property(expression, '', prop)
    library.recompile_material(material)
    assets.save_asset(path)
if not assets.does_asset_exist('/Game/Maps/Range'):
    world = unreal.EditorLevelLibrary.new_level('/Game/Maps/Range')
    if not world:
        raise RuntimeError('Could not create training map')
    unreal.EditorLevelLibrary.save_current_level()
tasks = []
for filename in sorted(os.listdir(os.path.join(root, 'SourceAssets', 'Audio'))):
    if filename.endswith('.wav'):
        task = unreal.AssetImportTask()
        task.set_editor_property('filename', os.path.join(root, 'SourceAssets', 'Audio', filename))
        task.set_editor_property('destination_path', '/Game/Audio')
        task.set_editor_property('automated', True)
        task.set_editor_property('replace_existing', True)
        task.set_editor_property('save', True)
        tasks.append(task)
asset_tools.import_asset_tasks(tasks)
for task in tasks:
    if not task.get_editor_property('imported_object_paths'):
        raise RuntimeError('Audio asset import failed: '+task.get_editor_property('filename'))

# Character: high-detail skinned mesh exported by scripts/export-unreal-character.mjs.
# glTF carries baked vertex colour (albedo) and TEXCOORD_0 R=roughness, G=metallic.
character_material_path = '/Game/Characters/M_Character'
character_material = assets.load_asset(character_material_path)
if character_material is None:
    character_material = asset_tools.create_asset('M_Character', '/Game/Characters', unreal.Material, unreal.MaterialFactoryNew())
    library = unreal.MaterialEditingLibrary
    vertex_color = library.create_material_expression(character_material, unreal.MaterialExpressionVertexColor)
    library.connect_material_property(vertex_color, 'RGB', unreal.MaterialProperty.MP_BASE_COLOR)
    finish = library.create_material_expression(character_material, unreal.MaterialExpressionTextureCoordinate)
    finish.set_editor_property('coordinate_index', 0)
    roughness = library.create_material_expression(character_material, unreal.MaterialExpressionComponentMask)
    roughness.set_editor_property('r', True)
    library.connect_material_expressions(finish, '', roughness, '')
    library.connect_material_property(roughness, '', unreal.MaterialProperty.MP_ROUGHNESS)
    metallic = library.create_material_expression(character_material, unreal.MaterialExpressionComponentMask)
    metallic.set_editor_property('g', True)
    library.connect_material_expressions(finish, '', metallic, '')
    library.connect_material_property(metallic, '', unreal.MaterialProperty.MP_METALLIC)
    character_material.set_editor_property('used_with_skeletal_mesh', True)
    library.recompile_material(character_material)
    assets.save_asset(character_material_path)
character_path = '/Game/Characters/SK_FieldAgent'
character_source = os.path.join(root, 'SourceAssets', 'Characters', 'field-agent_lod0.glb')
# Re-import when the exported GLB changed (for example after -Reexport), not only when the asset is missing,
# so the packaged mesh always matches Content/Data/character-rig.json.
character_stamp = os.path.join(unreal.Paths.project_saved_dir(), 'field-agent_lod0.sha256')
character_hash = None
if os.path.exists(character_source):
    with open(character_source, 'rb') as source:
        character_hash = hashlib.sha256(source.read()).hexdigest()
character_current = assets.does_asset_exist(character_path) and os.path.exists(character_stamp) and open(character_stamp).read().strip() == character_hash
if character_hash and not character_current:
    if assets.does_asset_exist(character_path):
        assets.delete_asset(character_path)
    task = unreal.AssetImportTask()
    task.set_editor_property('filename', character_source)
    task.set_editor_property('destination_path', '/Game/Characters')
    task.set_editor_property('automated', True)
    task.set_editor_property('replace_existing', True)
    task.set_editor_property('save', True)
    asset_tools.import_asset_tasks([task])
    imported = [assets.load_asset(p) for p in task.get_editor_property('imported_object_paths')]
    meshes = [a for a in imported if isinstance(a, unreal.SkeletalMesh)]
    if not meshes:
        meshes = [a for a in (assets.load_asset(p) for p in assets.list_assets('/Game/Characters', recursive=True)) if isinstance(a, unreal.SkeletalMesh)]
    if meshes:
        mesh = meshes[0]
        if mesh.get_path_name().split('.')[0] != character_path:
            assets.rename_asset(mesh.get_path_name().split('.')[0], character_path)
            mesh = assets.load_asset(character_path)
        materials = mesh.get_editor_property('materials')
        for slot in materials:
            slot.set_editor_property('material_interface', character_material)
        mesh.set_editor_property('materials', materials)
        assets.save_asset(character_path)
        os.makedirs(os.path.dirname(character_stamp), exist_ok=True)
        with open(character_stamp, 'w') as stamp:
            stamp.write(character_hash)
    else:
        # Non-fatal: the game falls back to its visible hit parts when SK_FieldAgent is missing.
        unreal.log_warning('Character import produced no SkeletalMesh; targets will draw hit parts.')
assets.save_directory('/Game', only_if_is_dirty=False, recursive=True)
unreal.log('VALOPRAC original assets prepared; no Riot recordings included.')
