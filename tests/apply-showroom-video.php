<?php
if (!defined('WP_CLI') || !WP_CLI || wp_get_environment_type() !== 'local') { exit; }
$dir=__DIR__.'/output';$before=json_decode(file_get_contents($dir.'/showroom-video-source.json'),true);
$post=get_post($before['id']);
if (!$post || $post->post_type!=='wp_template' || !hash_equals($before['hash'],hash('sha256',$post->post_content))) { WP_CLI::error('Template changed; newer edits preserved'); }
$candidate=file_get_contents($dir.'/showroom-video-candidate.html');
$old_raw=parse_blocks($post->post_content);$new_raw=parse_blocks($candidate);
// WordPress omits an explicitly stored empty optionStyle when serializing titles.
// Retain that existing declaration so this edit changes video settings only.
$restore=function($old,&$new)use(&$restore){foreach($old as $i=>$b){if(!isset($new[$i])||$b['blockName']!==$new[$i]['blockName'])continue;if(array_key_exists('optionStyle',$b['attrs'])&&$b['attrs']['optionStyle']===[]&&!array_key_exists('optionStyle',$new[$i]['attrs']))$new[$i]['attrs']['optionStyle']=[];$restore($b['innerBlocks'],$new[$i]['innerBlocks']);}};
$restore($old_raw,$new_raw);$candidate=serialize_blocks($new_raw);
$attrs=function($attributes,$name)use(&$attrs){
    if ($name==='core/video' && preg_match('/(?:^|\s)sp_field_/', $attributes['className']??'')) {
        unset($attributes['style']['dimensions']['aspectRatio']);
        if (empty($attributes['style']['dimensions'])) unset($attributes['style']['dimensions']);
        if (empty($attributes['style'])) unset($attributes['style']);
    }
    if ($name==='itmar/pickup-posts' && isset($attributes['blocksAttributesArray'])) {
        $cache=function($list)use(&$cache,&$attrs){foreach($list as &$b){$b['attributes']=$attrs($b['attributes'],$b['blockName']);$b['innerBlocks']=$cache($b['innerBlocks']??[]);}unset($b);return $list;};
        $attributes['blocksAttributesArray']=$cache($attributes['blocksAttributesArray']);
    }
    return $attributes;
};
$normalize=function($blocks)use(&$normalize,$attrs){foreach($blocks as &$b){$b['attrs']=$attrs($b['attrs'],$b['blockName']);$b['innerBlocks']=$normalize($b['innerBlocks']);unset($b['innerHTML'],$b['innerContent']);}unset($b);return $blocks;};
$old=$normalize(parse_blocks($post->post_content));$new=$normalize(parse_blocks($candidate));
if ($old!=$new) {
    $diff=[];$compare=function($a,$b,$path='')use(&$compare,&$diff){if(is_array($a)&&is_array($b)){foreach(array_unique(array_merge(array_keys($a),array_keys($b)))as$key){$compare($a[$key]??null,$b[$key]??null,$path.'.'.$key);}}elseif($a!==$b){$diff[]=['path'=>$path,'old'=>$a,'new'=>$b];}};$compare($old,$new);
    file_put_contents($dir.'/showroom-video-diff.json',wp_json_encode($diff));
    WP_CLI::error('Unexpected template changes');
}
wp_set_current_user(get_users(['role'=>'administrator','number'=>1])[0]->ID);wp_save_post_revision($post->ID);
$id=wp_update_post(['ID'=>$post->ID,'post_content'=>wp_slash($candidate)],true);
if (is_wp_error($id)) WP_CLI::error($id->get_error_message());
if (get_post_field('post_content',$id)!==$candidate) WP_CLI::error('Stored template differs');
echo wp_json_encode(['id'=>$id,'hash'=>hash('sha256',$candidate),'otherAttributesPreserved'=>true]);
