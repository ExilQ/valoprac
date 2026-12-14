"""Run in UE 5.7 Editor via -ExecutePythonScript after scripts/export-unreal-weapons.mjs.

Imports the weapon textures from SourceAssets/Weapons into /Game/Weapons/Textures and creates the
three materials that UValopracGun uses: M_Gun (textured metal, wood and polymer with baked wear and
ambient occlusion in the vertex colour), M_GunGlass (optics) and M_GunFlash (muzzle flash).
The gun meshes themselves are read at runtime from Content/Weapons/*.vgun, so nothing else is imported.
"""
import os
import unreal

root = unreal.Paths.project_dir()
source = os.path.join(root, 'SourceAssets', 'Weapons')
assets = unreal.EditorAssetLibrary
library = unreal.MaterialEditingLibrary
asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
assets.make_directory('/Game/Weapons')
assets.make_directory('/Game/Weapons/Textures')

if not os.path.isdir(source):
    raise RuntimeError('Run node scripts/export-unreal-weapons.mjs first: ' + source + ' is missing')


def is_normal(name):
    return name.endswith('_normal') or name.endswith('_n')


def is_rough(name):
    return name.endswith('_rough')


# 1. Textures. Normal maps come from three.js / glTF (OpenGL, +Y up), so the green channel is flipped.
tasks = []
for filename in sorted(os.listdir(source)):
    if filename.lower().endswith(('.jpg', '.jpeg', '.png')):
        task = unreal.AssetImportTask()
        task.set_editor_property('filename', os.path.join(source, filename))
        task.set_editor_property('destination_path', '/Game/Weapons/Textures')
        task.set_editor_property('automated', True)
        task.set_editor_property('replace_existing', True)
        task.set_editor_property('save', False)
        tasks.append(task)
asset_tools.import_asset_tasks(tasks)
for task in tasks:
    paths = task.get_editor_property('imported_object_paths')
    if not paths:
        raise RuntimeError('Weapon texture import failed: ' + task.get_editor_property('filename'))
    texture = assets.load_asset(paths[0])
    name = os.path.splitext(os.path.basename(task.get_editor_property('filename')))[0]
    if is_normal(name):
        texture.set_editor_property('compression_settings', unreal.TextureCompressionSettings.TC_NORMALMAP)
        texture.set_editor_property('srgb', False)
        texture.set_editor_property('flip_green_channel', True)
    elif is_rough(name):
        texture.set_editor_property('compression_settings', unreal.TextureCompressionSettings.TC_MASKS)
        texture.set_editor_property('srgb', False)
    texture.set_editor_property('lod_group', unreal.TextureGroup.TEXTUREGROUP_WEAPON)
    assets.save_asset(paths[0], only_if_is_dirty=False)

white = assets.load_asset('/Engine/EngineResources/WhiteSquareTexture')
flat = assets.load_asset('/Engine/EngineMaterials/DefaultNormal')


def expression(material, kind, x, y):
    return library.create_material_expression(material, kind, x, y)


def scalar(material, name, value, x, y):
    node = expression(material, unreal.MaterialExpressionScalarParameter, x, y)
    node.set_editor_property('parameter_name', name)
    node.set_editor_property('default_value', value)
    return node


def vector(material, name, value, x, y):
    node = expression(material, unreal.MaterialExpressionVectorParameter, x, y)
    node.set_editor_property('parameter_name', name)
    node.set_editor_property('default_value', unreal.LinearColor(*value))
    return node


def texture(material, name, default, sampler, x, y):
    node = expression(material, unreal.MaterialExpressionTextureSampleParameter2D, x, y)
    node.set_editor_property('parameter_name', name)
    node.set_editor_property('texture', default)
    node.set_editor_property('sampler_type', sampler)
    return node


def binary(material, kind, a, a_out, b, b_out, x, y):
    node = expression(material, kind, x, y)
    library.connect_material_expressions(a, a_out, node, 'A')
    library.connect_material_expressions(b, b_out, node, 'B')
    return node


def lerp(material, a, a_out, b, b_out, alpha, alpha_out, x, y):
    node = expression(material, unreal.MaterialExpressionLinearInterpolate, x, y)
    library.connect_material_expressions(a, a_out, node, 'A')
    library.connect_material_expressions(b, b_out, node, 'B')
    library.connect_material_expressions(alpha, alpha_out, node, 'Alpha')
    return node


def constant(material, value, x, y):
    node = expression(material, unreal.MaterialExpressionConstant, x, y)
    node.set_editor_property('r', value)
    return node


def constant3(material, value, x, y):
    node = expression(material, unreal.MaterialExpressionConstant3Vector, x, y)
    node.set_editor_property('constant', unreal.LinearColor(value[0], value[1], value[2], 1))
    return node


def fresh(name):
    path = '/Game/Weapons/' + name
    if assets.does_asset_exist(path):
        assets.delete_asset(path)
    return asset_tools.create_asset(name, '/Game/Weapons', unreal.Material, unreal.MaterialFactoryNew()), path


# 2. M_Gun. Vertex colour R = baked wear (edges, chips, rub), G = baked ambient occlusion.
material, path = fresh('M_Gun')
colour = expression(material, unreal.MaterialExpressionVertexColor, -1400, 300)
albedo = texture(material, 'Albedo', white, unreal.MaterialSamplerType.SAMPLERTYPE_COLOR, -1400, -400)
tint = vector(material, 'Tint', (1, 1, 1, 1), -1400, -150)
wear_colour = vector(material, 'WearColor', (.55, .55, .55, 1), -1100, -150)
base = binary(material, unreal.MaterialExpressionMultiply, albedo, 'RGB', tint, '', -1100, -400)
worn = lerp(material, base, '', wear_colour, '', colour, 'R', -800, -350)
occlusion = lerp(material, constant(material, 1, -1100, 50), '', colour, 'G', constant(material, .4, -1100, 120), '', -800, 50)
library.connect_material_property(binary(material, unreal.MaterialExpressionMultiply, worn, '', occlusion, '', -500, -300), '', unreal.MaterialProperty.MP_BASE_COLOR)
library.connect_material_property(colour, 'G', unreal.MaterialProperty.MP_AMBIENT_OCCLUSION)
rough_map = texture(material, 'Rough', white, unreal.MaterialSamplerType.SAMPLERTYPE_MASKS, -1400, 500)
rough = binary(material, unreal.MaterialExpressionMultiply, rough_map, 'G', scalar(material, 'Roughness', .5, -1400, 750), '', -1100, 550)
rough = lerp(material, rough, '', scalar(material, 'WearRoughness', .35, -1100, 750), '', colour, 'R', -800, 550)
library.connect_material_property(rough, '', unreal.MaterialProperty.MP_ROUGHNESS)
metal = lerp(material, scalar(material, 'Metallic', 0, -1100, 900), '', scalar(material, 'WearMetallic', 1, -1100, 980), '', colour, 'R', -800, 900)
library.connect_material_property(metal, '', unreal.MaterialProperty.MP_METALLIC)
normal_map = texture(material, 'Normal', flat, unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL, -1400, 1100)
normal = lerp(material, constant3(material, (0, 0, 1), -1100, 1100), '', normal_map, 'RGB', scalar(material, 'NormalStrength', .6, -1100, 1250), '', -800, 1150)
library.connect_material_property(normal, '', unreal.MaterialProperty.MP_NORMAL)
heat = binary(material, unreal.MaterialExpressionMultiply, vector(material, 'HeatColor', (1, .25, .05, 1), -1100, 1400), '', scalar(material, 'Heat', 0, -1100, 1500), '', -800, 1400)
glow = binary(material, unreal.MaterialExpressionAdd, vector(material, 'Emissive', (0, 0, 0, 1), -800, 1550), '', heat, '', -500, 1450)
library.connect_material_property(glow, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
library.recompile_material(material)
assets.save_asset(path, only_if_is_dirty=False)

# 3. M_GunGlass: optic lenses and sight glass.
material, path = fresh('M_GunGlass')
material.set_editor_property('blend_mode', unreal.BlendMode.BLEND_TRANSLUCENT)
material.set_editor_property('translucency_lighting_mode', unreal.TranslucencyLightingMode.TLM_SURFACE)
library.connect_material_property(vector(material, 'Tint', (.2, .3, .35, 1), -600, 0), '', unreal.MaterialProperty.MP_BASE_COLOR)
library.connect_material_property(scalar(material, 'Opacity', .35, -600, 200), '', unreal.MaterialProperty.MP_OPACITY)
library.connect_material_property(scalar(material, 'Roughness', .05, -600, 300), '', unreal.MaterialProperty.MP_ROUGHNESS)
library.connect_material_property(scalar(material, 'Metallic', 0, -600, 400), '', unreal.MaterialProperty.MP_METALLIC)
library.connect_material_property(vector(material, 'Emissive', (0, 0, 0, 1), -600, 500), '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
library.recompile_material(material)
assets.save_asset(path, only_if_is_dirty=False)

# 4. M_GunFlash: additive, unlit; vertex colour R fades the blades and the star toward their tips.
material, path = fresh('M_GunFlash')
material.set_editor_property('blend_mode', unreal.BlendMode.BLEND_ADDITIVE)
material.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
material.set_editor_property('two_sided', True)
colour = expression(material, unreal.MaterialExpressionVertexColor, -900, 200)
flame = binary(material, unreal.MaterialExpressionMultiply, constant3(material, (1, .62, .3), -900, 0), '', colour, 'R', -600, 50)
flame = binary(material, unreal.MaterialExpressionMultiply, flame, '', scalar(material, 'Intensity', 12, -900, 350), '', -300, 100)
library.connect_material_property(flame, '', unreal.MaterialProperty.MP_EMISSIVE_COLOR)
library.recompile_material(material)
assets.save_asset(path, only_if_is_dirty=False)

assets.save_directory('/Game/Weapons', only_if_is_dirty=False, recursive=True)
unreal.log('VALOPRAC weapon textures and materials prepared ({} textures).'.format(len(tasks)))
