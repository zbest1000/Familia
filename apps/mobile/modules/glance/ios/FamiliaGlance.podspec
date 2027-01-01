# Builds the iPhone part of this module into the app. Nothing here goes to anyone else, so the version
# and the address say nothing.
Pod::Spec.new do |s|
  s.name           = 'FamiliaGlance'
  s.version        = '1.0.0'
  s.summary        = 'The files for widgets, watch and Siri'
  s.description    = 'The files for widgets, watch and Siri, and the way to the watch'
  s.license        = { :type => 'UNLICENSED' }
  s.author         = 'Familia'
  s.homepage       = 'https://example.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Network', 'WidgetKit', 'WatchConnectivity'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
  s.source_files = '*.swift'
end
