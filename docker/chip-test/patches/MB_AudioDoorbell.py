"""Matterbridge audio-only regression tests for the CHIP controller, separate from the SDK certification cases."""

import asyncio

import matter.clusters as Clusters
from matter import ChipDeviceCtrl
from matter.clusters.Types import NullValue
from matter.interaction_model import InteractionModelError, Status
from matter.testing.decorators import async_test_body
from matter.testing.matter_testing import MatterBaseTest
from matter.testing.runner import default_matter_test_main
from matter.webrtc import WebRTCManager
from mobly import asserts
from TC_WEBRTCPTestBase import WEBRTCPTestBase

AV = Clusters.CameraAvStreamManagement
RTC = Clusters.WebRTCTransportProvider
LIVE = Clusters.Globals.Enums.StreamUsageEnum.kLiveView
LARGE = ChipDeviceCtrl.TransportPayloadCapability.LARGE_PAYLOAD


class MB_AudioDoorbell(MatterBaseTest, WEBRTCPTestBase):
    async def read(self, cluster, attribute):
        return await self.read_single_attribute_check_success(endpoint=self.get_endpoint(), cluster=cluster, attribute=attribute)

    async def send(self, command):
        return await self.send_single_cmd(endpoint=self.get_endpoint(), cmd=command, payloadCapability=LARGE)

    async def reject(self, command, status):
        with asserts.assert_raises(InteractionModelError) as error:
            await self.send(command)
        asserts.assert_equal(error.exception.status, status, type(command).__name__)

    @async_test_body
    async def test_profile(self):
        # Matter 1.6.1 Device Library § 16.5.4 and § 16.5.5.
        descriptor = Clusters.Descriptor
        types = await self.read(descriptor, descriptor.Attributes.DeviceTypeList)
        asserts.assert_in((0x0141, 2), [(t.deviceType, t.revision) for t in types], "Audio Doorbell revision 2")
        servers = await self.read(descriptor, descriptor.Attributes.ServerList)
        clients = await self.read(descriptor, descriptor.Attributes.ClientList)
        for cluster in (Clusters.Identify, Clusters.Switch, AV, RTC):
            asserts.assert_in(cluster.id, servers, cluster.__name__)
        for cluster, prefix in ((RTC, "WEBRTCP"), (Clusters.WebRTCTransportRequestor, "WEBRTCR"), (Clusters.Chime, "CHIME")):
            asserts.assert_equal(cluster.id in servers, self.check_pics(prefix + ".S"), prefix + " server")
            asserts.assert_equal(cluster.id in clients, self.check_pics(prefix + ".C"), prefix + " client")
        asserts.assert_equal(await self.read(AV, AV.Attributes.FeatureMap), AV.Bitmaps.Feature.kAudio, "Only Audio is enabled")
        for cluster, prefix, attributes, commands in ((AV, "AVSM.S", 42, 14), (RTC, "WEBRTCP.S", 1, 7)):
            attrs = cluster.Attributes
            features = sum(1 << bit for bit in range(32) if self.check_pics(f"{prefix}.F{bit:02X}"))
            asserts.assert_equal(await self.read(cluster, attrs.FeatureMap), features, prefix + " feature map")
            expected = {i for i in range(attributes) if self.check_pics(f"{prefix}.A{i:04X}")}
            actual = {i for i in await self.read(cluster, attrs.AttributeList) if i < 0xFFF8}
            asserts.assert_equal(actual, expected, prefix + " attributes")
            for attr, direction in ((attrs.AcceptedCommandList, "Rsp"), (attrs.GeneratedCommandList, "Tx")):
                expected = {i for i in range(commands) if self.check_pics(f"{prefix}.C{i:02X}.{direction}")}
                asserts.assert_equal(set(await self.read(cluster, attr)), expected, prefix + " commands " + direction)

    async def set_privacy(self, enabled):
        self.write_to_app_pipe({"Name": "SetHardPrivacyModeOn", "Value": enabled})
        for _ in range(20):
            if await self.read(AV, AV.Attributes.HardPrivacyModeOn) == enabled:
                return
            await asyncio.sleep(0.1)
        asserts.fail(f"HardPrivacyModeOn did not become {enabled}")

    @async_test_body
    async def test_validation(self):
        # Matter 1.6.1 Application Cluster § 11.5.6.1.10 and § 11.5.6.3.12.
        audio_id = await self.allocate_one_audio_stream()
        request = dict(streamUsage=LIVE, originatingEndpointID=1)
        provide = dict(request, webRTCSessionID=NullValue, sdp="v=0\r\n")
        offers = [(RTC.Commands.SolicitOffer, request), (RTC.Commands.ProvideOffer, provide)]
        try:
            for command, args in offers:
                await self.reject(command(**args), Status.InvalidCommand)
                await self.reject(command(**args, videoStreams=[0]), Status.InvalidInState)
                await self.reject(command(**args, audioStreams=[audio_id, audio_id]), Status.AlreadyExists)
                await self.reject(command(**args, audioStreams=[audio_id + 1]), Status.DynamicConstraintError)
            await self.set_privacy(True)
            for command, args in offers:
                await self.reject(command(**args, audioStreams=[audio_id]), Status.InvalidInState)
            asserts.assert_equal(await self.read(RTC, RTC.Attributes.CurrentSessions), [], "Rejected offers created sessions")
            streams = await self.read(AV, AV.Attributes.AllocatedAudioStreams)
            asserts.assert_equal(streams[0].referenceCount, 0, "Rejected offers retained audio")
        finally:
            await self.set_privacy(False)
            await self.send(AV.Commands.AudioStreamDeallocate(audioStreamID=audio_id))

    async def exercise_offer(self, solicit):
        endpoint = self.get_endpoint()
        asserts.assert_equal(await self.read(AV, AV.Attributes.AllocatedAudioStreams), [], "Expected an empty allocation list")
        audio_id = await self.allocate_one_audio_stream()
        deallocate = AV.Commands.AudioStreamDeallocate(audioStreamID=audio_id)
        manager = WebRTCManager(event_loop=self.event_loop)
        try:
            peer = manager.create_peer(node_id=self.dut_node_id, fabric_index=self.default_controller.GetFabricIndexInternal(),
                                       endpoint=endpoint)
            # The image's native WebRTC client sends the revision 1 fields only.
            args = dict(streamUsage=LIVE, originatingEndpointID=1, audioStreamID=audio_id)
            if solicit:
                command = RTC.Commands.SolicitOffer(**args)
            else:
                peer.create_offer()
                command = RTC.Commands.ProvideOffer(**args, webRTCSessionID=NullValue, sdp=await peer.get_local_offer())
            reply = await peer.send_command(cmd=command, endpoint=endpoint, payloadCapability=LARGE)
            session_id = reply.webRTCSessionID
            try:
                manager.session_id_created(session_id, self.dut_node_id)
                asserts.assert_equal(reply.audioStreamID, audio_id, "Audio stream response")
                if solicit:
                    asserts.assert_false(reply.deferredOffer, "Wired doorbell should offer immediately")
                    received_id, sdp = await peer.get_remote_offer(timeout_s=10)
                else:
                    received_id, sdp = await peer.get_remote_answer(timeout_s=10)
                asserts.assert_equal(received_id, session_id, "Requestor callback session")
                media = sdp.replace("\r", "").split("\nm=")[1:]
                audio = [m for m in media if m.startswith("audio ")]
                asserts.assert_equal(len(audio), 1, "Expected one audio section")
                asserts.assert_in("a=sendonly", audio[0], "Expected send-only audio")
                for video in (m for m in media if m.startswith("video ")):
                    asserts.assert_false(solicit, "Audio Doorbell offered video")
                    asserts.assert_in("a=inactive", video, "Unexpected active video")
                sessions = await self.read(RTC, RTC.Attributes.CurrentSessions)
                asserts.assert_equal([s.id for s in sessions], [session_id], "CurrentSessions")
                asserts.assert_equal(sessions[0].audioStreams, [audio_id], "Selected audio stream")
                asserts.assert_false(sessions[0].videoStreams, "Unexpected video stream")
                streams = await self.read(AV, AV.Attributes.AllocatedAudioStreams)
                asserts.assert_equal(len(streams), 1, "Expected one audio stream")
                asserts.assert_equal(streams[0].referenceCount, 1, "Active stream reference")
                await self.reject(deallocate, Status.InvalidInState)
            finally:
                await self.send(RTC.Commands.EndSession(webRTCSessionID=session_id, reason=Clusters.Globals.Enums.WebRTCEndReasonEnum.kUserHangup))
            asserts.assert_equal(await self.read(RTC, RTC.Attributes.CurrentSessions), [], "EndSession left a session")
            streams = await self.read(AV, AV.Attributes.AllocatedAudioStreams)
            asserts.assert_equal(streams[0].referenceCount, 0, "EndSession left a stream reference")
        finally:
            await manager.close_all()
            await self.send(deallocate)

    @async_test_body
    async def test_solicit(self):
        await self.exercise_offer(solicit=True)

    @async_test_body
    async def test_provide(self):
        await self.exercise_offer(solicit=False)


if __name__ == "__main__":
    default_matter_test_main()
